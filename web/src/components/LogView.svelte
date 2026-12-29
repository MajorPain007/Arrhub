<script lang="ts">
  import { untrack } from 'svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import { offer } from '../lib/pagetools.svelte.ts';
  import type { Instance } from '../lib/instances.ts';
  import { saveFile } from '../lib/save.ts';
  import { filterRows } from '../lib/logs.ts';
  import { poll } from '../lib/poll.ts';
  import { apiBase, clearCall, logFilePath, logFilesPath, logPagePath, tailLines, whenText, type LogClear } from '../lib/system.ts';

  type LogFile = { id: number; filename: string; lastWriteTime: string };
  type Row = { id: number; time: string; level: string; logger: string; message: string };

  const maxLines = 2000;
  const levels = ['', 'debug', 'info', 'warn', 'error', 'fatal'];

  let { instance, only }: { instance: Instance; only?: 'files' | 'table' } = $props();
  let base = $derived(apiBase(instance.id, instance.type));

  let head: HTMLElement | undefined = $state();
  let mode = $state<'files' | 'table'>(untrack(() => only ?? 'table'));
  let files = $state<LogFile[] | null>(null);
  let name = $state('');
  let text = $state<{ text: string; dropped: number } | null>(null);
  let rows = $state<Row[] | null>(null);
  let total = $state(0);
  let page = $state(1);
  let level = $state('');
  let error = $state('');
  let busy = $state(false);
  let term = $state('');
  let auto = $state(false);
  let updater = $state(false);
  let clearing = $state<LogClear | null>(null);
  let clearOpen = $state(false);
  let shown = $derived(filterRows(rows ?? [], term));

  let latest = 0;
  let opened = 0;

  async function loadFiles() {
    const mine = ++opened;
    try {
      const next = await request<LogFile[]>('GET', logFilesPath(base, updater));
      if (mine !== opened) return;
      files = next;
      error = '';
      name = '';
      text = null;
      if (files.length) await open(files[0].filename);
    } catch (e) {
      if (mine === opened) error = messageOf(e);
    }
  }

  async function open(file: string) {
    const mine = ++opened;
    name = file;
    text = null;
    busy = true;
    try {
      const next = await request<string>('GET', logFilePath(base, file, updater));
      if (mine !== opened) return;
      text = tailLines(next, maxLines);
      error = '';
    } catch (e) {
      if (mine === opened) error = messageOf(e);
    } finally {
      if (mine === opened) busy = false;
    }
  }

  async function loadRows() {
    const mine = ++latest;
    try {
      const res = await request<{ records: Row[]; totalRecords: number }>('GET', logPagePath(base, page, level));
      if (mine !== latest) return;
      rows = res.records;
      total = res.totalRecords;
      error = '';
    } catch (e) {
      if (mine === latest) error = messageOf(e);
    }
  }

  async function download() {
    try {
      await saveFile(logFilePath(base, name, updater), name);
    } catch (e) {
      error = messageOf(e);
    }
  }

  function pickKind(next: boolean) {
    updater = next;
    files = null;
    void loadFiles();
  }

  async function clear() {
    const c = clearCall(base, clearing!);
    await request(c.method, c.path, c.body);
    await new Promise((r) => setTimeout(r, 1500));
    if (clearing === 'events') go(1);
    else await loadFiles();
  }

  function ask(what: LogClear) {
    clearing = what;
    clearOpen = true;
  }

  function show(next: 'files' | 'table') {
    mode = next;
    if (next === 'files' && !files) void loadFiles();
  }

  function go(to: number) {
    page = to;
    void loadRows();
  }

  $effect(() => {
    if (mode !== 'table') return;
    const on = auto;
    return untrack(() => (on ? poll(loadRows, 5000) : void loadRows()));
  });

  if (untrack(() => only) === 'files') void loadFiles();

  offer(() => ({
    tools:
      mode === 'files'
        ? [
            { label: t('log.reload'), icon: 'refresh', disabled: busy, onclick: loadFiles },
            { label: t('log.clearFiles'), icon: 'trash', disabled: !files?.length, onclick: () => ask(updater ? 'updater' : 'files') },
            { label: t('log.app'), icon: 'logs', group: 2, pressed: !updater, onclick: () => pickKind(false) },
            { label: t('log.updater'), icon: 'logs', group: 2, pressed: updater, onclick: () => pickKind(true) },
          ]
        : [
            { label: t('log.reload'), icon: 'refresh', disabled: busy, onclick: loadRows },
            { label: t('log.clearEvents'), icon: 'trash', disabled: busy || !total, onclick: () => ask('events') },
          ],
  }));
</script>

{#if !only}<div class="bar">
  <h2>{t('menu.logs')}</h2>
  <div class="actions">
    <button class="btn small" aria-pressed={mode === 'table'} onclick={() => show('table')}>{t('log.events')}</button>
    <button class="btn small" aria-pressed={mode === 'files'} onclick={() => show('files')}>{t('log.files')}</button>
  </div>
</div>{/if}

{#if error}<Notice>{t('log.failed', { error })}</Notice>{/if}

{#if mode === 'files'}
  {#if !only}<div class="actions kinds">
    <button class="btn small" aria-pressed={!updater} onclick={() => pickKind(false)}>{t('log.app')}</button>
    <button class="btn small" aria-pressed={updater} onclick={() => pickKind(true)}>{t('log.updater')}</button>
    <button class="btn small danger" disabled={!files?.length} onclick={() => ask(updater ? 'updater' : 'files')}>{t('log.clearFiles')}</button>
  </div>{/if}
  {#if !files}
    {#if !error}<Skeleton rows={4} label={t('log.loadingFiles')} />{/if}
  {:else if files.length === 0}
    <p class="dim">{t('log.noFiles')}</p>
  {:else}
    {#if only}
      <table class="list">
        <thead><tr><th>{t('log.file')}</th><th>{t('log.written')}</th></tr></thead>
        <tbody>
          {#each files as f (f.id)}
            <tr class:on={f.filename === name}>
              <td data-label={t('log.file')}><button class="btn small ghost" aria-pressed={f.filename === name} onclick={() => (void open(f.filename), head?.scrollIntoView({ block: 'start' }))}>{f.filename}</button></td>
              <td data-label={t('log.written')}>{whenText(f.lastWriteTime)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    <div class="bar">
      {#if only}<h2 bind:this={head}>{name}</h2>{:else}<label class="inline">
        <span class="dim">{t('log.file')}</span>
        <select class="input" value={name} onchange={(e) => open(e.currentTarget.value)}>
          {#each files as f (f.id)}<option value={f.filename}>{f.filename} ({whenText(f.lastWriteTime)})</option>{/each}
        </select>
      </label>{/if}
      <div class="actions">
        <button class="btn small" disabled={busy} onclick={() => open(name)}>{t('log.reload')}</button>
        <button class="btn small" onclick={download}>{t('log.download')}</button>
      </div>
    </div>
    {#if !text}
      {#if busy}<Skeleton rows={4} label={t('log.loading')} />{/if}
    {:else}
      {#if text.dropped}<p class="dim">{t('log.dropped', { lines: maxLines, count: text.dropped })}</p>{/if}
      <div class="log" role="textbox" aria-multiline="true" aria-readonly="true" tabindex="0" aria-label={t('log.fileLabel', { name })}>{text.text}</div>
    {/if}
  {/if}
{:else}
  <div class="bar">
    <label class="inline">
      <span class="dim">{t('log.level')}</span>
      <select class="input" bind:value={level} onchange={() => go(1)}>
        {#each levels as l (l)}<option value={l}>{l || t('log.all')}</option>{/each}
      </select>
    </label>
    <div class="actions">
      <input class="input" type="search" placeholder={t('log.search')} aria-label={t('log.search')} bind:value={term} />
      <label class="check"><input type="checkbox" bind:checked={auto} /> {t('log.auto')}</label>
      <button class="btn small" disabled={busy} onclick={loadRows}>{t('log.reload')}</button>
      <button class="btn small danger" disabled={busy || !total} onclick={() => ask('events')}>{t('log.clearEvents')}</button>
      <button class="btn small" disabled={busy || page <= 1} onclick={() => go(page - 1)}>{t('pager.newer')}</button>
      <span class="dim">{t('pager.page', { page, pages: Math.max(1, Math.ceil(total / 50)) })}</span>
      <button class="btn small" disabled={busy || page * 50 >= total} onclick={() => go(page + 1)}>{t('pager.older')}</button>
    </div>
  </div>
  {#if !rows}
    {#if !error}<Skeleton rows={4} label={t('log.loading')} />{/if}
  {:else if shown.length === 0}
    <p class="dim">{t('log.noEntries')}</p>
  {:else}
    <table class="list">
      <thead><tr><th>{t('log.time')}</th><th>{t('log.level')}</th><th>{t('act.col.source')}</th><th>{t('act.col.message')}</th></tr></thead>
      <tbody>
        {#each shown as r (r.id)}
          <tr>
            <td data-label={t('log.time')}>{whenText(r.time)}</td>
            <td data-label={t('log.level')}><span class="badge" class:err={r.level === 'error' || r.level === 'fatal'}>{r.level}</span></td>
            <td data-label={t('act.col.source')} class="msg">{r.logger}</td>
            <td data-label={t('act.col.message')} class="msg">{r.message}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
{/if}

<ConfirmDialog bind:open={clearOpen} title={clearing === 'events' ? t('log.clearEventsTitle') : t('log.clearFilesTitle')} label={t('blocklist.clear')} danger onconfirm={clear}>
  <p>{t(`log.clearText.${clearing ?? 'files'}`, { name: instance.name || instance.id })}</p>
</ConfirmDialog>

<style>
  .kinds {
    justify-content: flex-start;
    margin: 0 0 var(--s3);
  }

  .inline {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
  }

  .inline .input {
    min-width: 0;
  }

  .log {
    max-height: 60vh;
    margin: 0;
    padding: var(--s3);
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel2);
    font-size: var(--fs-s);
    white-space: pre;
  }

  .check {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  .msg {
    overflow-wrap: anywhere;
  }

  button[aria-pressed='true'] {
    border-color: var(--acc);
  }
</style>
