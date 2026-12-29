<script lang="ts">
  import { untrack } from 'svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import FieldPicker from './FieldPicker.svelte';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import Notice from './Notice.svelte';
  import OptionsHead from './OptionsHead.svelte';
  import Pager from './Pager.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import { offer } from '../lib/pagetools.svelte.ts';
  import type { Instance } from '../lib/instances.ts';
  import { saveFile } from '../lib/save.ts';
  import { filterRows } from '../lib/logs.ts';
  import { hrefFor } from '../lib/router.ts';
  import { linkParts } from '../lib/url.ts';
  import { poll } from '../lib/poll.ts';
  import { keepFields, storedFields } from '../lib/tablefields.ts';
  import { apiBase, clearCall, logFilePath, logFilesPath, dayCell, logPagePath, tailLines, whenText, type LogClear } from '../lib/system.ts';

  type LogFile = { id: number; filename: string; lastWriteTime: string };
  type Row = { id: number; time: string; level: string; logger: string; message: string; exception?: string };

  const maxLines = 2000;
  const levels = ['', 'debug', 'info', 'warn', 'error', 'fatal'];

  let { instance, only }: { instance: Instance; only?: 'files' | 'table' } = $props();
  let base = $derived(apiBase(instance.id, instance.type));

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
  let info = $state<Row | null>(null);
  let infoOpen = $state(false);
  let clearing = $state<LogClear | null>(null);
  let clearOpen = $state(false);
  let shown = $derived(filterRows(rows ?? [], term));

  let folder = $state('');
  let hint = $derived(linkParts(t('log.levelHint')));

  const eventFields = () => [{ key: 'time', label: t('log.time') }, { key: 'logger', label: t('log.component') }, { key: 'message', label: t('act.col.message') }];
  let fields = $state(storedFields('events', ['time', 'logger', 'message']));
  let optioning = $state(false);
  let downward = $state(true);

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
      if (files.length && !only) await open(files[0].filename);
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
      const res = await request<{ records: Row[]; totalRecords: number }>('GET', logPagePath(base, page, level, downward));
      if (mine !== latest) return;
      rows = res.records;
      total = res.totalRecords;
      error = '';
    } catch (e) {
      if (mine === latest) error = messageOf(e);
    }
  }

  async function download(file: string) {
    try {
      await saveFile(logFilePath(base, file, updater), file);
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

  if (untrack(() => only) === 'files') {
    void loadFiles();
    request<{ appData: string }>('GET', `${untrack(() => base)}/system/status`).then((s) => (folder = `${s.appData}/logs`), () => {});
  }

  offer(() => ({
    ...(mode === 'files'
      ? {
          pages: {
            label: t(updater ? 'log.updater' : 'log.app'),
            list: [
              { label: t('log.app'), on: !updater, onclick: () => pickKind(false) },
              { label: t('log.updater'), on: updater, onclick: () => pickKind(true) },
            ],
          },
          tools: [
            { label: t('log.reload'), icon: 'refresh', disabled: busy, onclick: loadFiles },
            { label: t('log.clearFiles'), icon: 'trash', disabled: !files?.length, onclick: () => ask(updater ? 'updater' : 'files') },
          ],
        }
      : {
          tools: [
            { label: t('log.reload'), icon: 'refresh', disabled: busy, onclick: loadRows },
            { label: t('log.clearEvents'), icon: 'trash', disabled: busy || !total, onclick: () => ask('events') },
            { label: t('wanted.options'), icon: 'options', end: true, onclick: () => (optioning = true) },
          ],
          filter: ['', 'info', 'warn', 'error'].map((l) => ({ label: l ? t(`log.filter.${l as 'info'}`) : t('log.all'), on: level === l, onclick: () => ((level = l), go(1)) })),
        }),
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
      <Notice kind="info">{t('log.location', { location: folder })}<br />{hint[0]}<a href={hrefFor({ page: 'app', id: instance.id, area: 'settings', sub: 'host' })}>{hint[1]}</a>{hint[2]}</Notice>
      <table class="list">
        <thead><tr><th>{t('log.file')}</th><th class="written">{t('log.written')}</th><th class="end"><span class="sr">{t('log.download')}</span></th></tr></thead>
        <tbody>
          {#each files as f (f.id)}
            <tr class:on={f.filename === name}>
              <td data-label={t('log.file')}><button class="btn linkish plain" aria-pressed={f.filename === name} onclick={() => void open(f.filename)}>{f.filename}</button></td>
              <td data-label={t('log.written')} title={whenText(f.lastWriteTime)}>{dayCell(f.lastWriteTime)}</td>
              <td class="end"><button class="btn linkish" onclick={() => download(f.filename)}>{t('log.download')}</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    {#if name}<div class="bar">
      {#if only}<h2 {@attach (at) => at.scrollIntoView({ block: 'center' })}>{name}</h2>{:else}<label class="inline">
        <span class="dim">{t('log.file')}</span>
        <select class="input" value={name} onchange={(e) => open(e.currentTarget.value)}>
          {#each files as f (f.id)}<option value={f.filename}>{f.filename} ({whenText(f.lastWriteTime)})</option>{/each}
        </select>
      </label>{/if}
      <div class="actions">
        <button class="btn small" disabled={busy} onclick={() => open(name)}>{t('log.reload')}</button>
        <button class="btn small" onclick={() => download(name)}>{t('log.download')}</button>
      </div>
    </div>{/if}
    {#if !text}
      {#if busy}<Skeleton rows={4} label={t('log.loading')} />{/if}
    {:else}
      {#if text.dropped}<p class="dim">{t('log.dropped', { lines: maxLines, count: text.dropped })}</p>{/if}
      <div class="log" role="textbox" aria-multiline="true" aria-readonly="true" tabindex="0" aria-label={t('log.fileLabel', { name })}>{text.text}</div>
    {/if}
  {/if}
{:else}
  {#if !only}<div class="bar">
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
    </div>
  </div>{/if}
  {#if !rows}
    {#if !error}<Skeleton rows={4} label={t('log.loading')} />{/if}
  {:else if shown.length === 0}
    <p class="dim">{t('log.noEntries')}</p>
  {:else}
    <table class="list">
      <thead><tr><th class="icons"><span class="sr">{t('log.level')}</span></th>{#if fields.includes('time')}<th class="time"><button type="button" class="btn linkish plain" onclick={() => ((downward = !downward), go(1))}>{t('log.time')}<Icon name={downward ? 'sortDown' : 'sortUp'} size={14} /></button></th>{/if}{#if fields.includes('logger')}<th class="logger">{t('log.component')}</th>{/if}{#if fields.includes('message')}<th>{t('act.col.message')}</th>{/if}<OptionsHead onoptions={only ? () => (optioning = true) : undefined} /></tr></thead>
      <tbody>
        {#each shown as r (r.id)}
          <tr class="click" onclick={() => ((info = r), (infoOpen = true))}>
            <td class="icons {r.level}" title={r.level}><Icon name={r.level === 'info' ? 'info' : r.level === 'warn' || r.level === 'error' || r.level === 'fatal' ? 'error' : 'lost'} /><span class="sr">{r.level}</span></td>
            {#if fields.includes('time')}<td data-label={t('log.time')} title={whenText(r.time)}>{dayCell(r.time)}</td>{/if}
            {#if fields.includes('logger')}<td data-label={t('log.component')} class="logger">{r.logger}</td>{/if}
            {#if fields.includes('message')}<td data-label={t('act.col.message')} class="msg"><button class="btn linkish plain" onclick={() => ((info = r), (infoOpen = true))}>{r.message}</button></td>{/if}
            <td class="end"></td>
          </tr>
        {/each}
      </tbody>
    </table>
    <Pager {page} pages={Math.max(1, Math.ceil(total / 50))} {total} disabled={busy} onpage={go} />
  {/if}
{/if}

<FieldPicker bind:open={optioning} title={t('library.tableOptions')} options={eventFields()} value={fields} onchange={(next) => (fields = keepFields('events', next))} />

<Dialog bind:open={infoOpen} title={t('log.details')}>
  <p class="code">{info?.message}</p>
  {#if info?.exception}<h3>{t('log.exception')}</h3><p class="code">{info.exception}</p>{/if}
  <div class="actions"><button class="btn" onclick={() => (infoOpen = false)}>{t('common.close')}</button></div>
</Dialog>

<ConfirmDialog bind:open={clearOpen} title={clearing === 'events' ? t('log.clearEventsTitle') : t('log.clearFilesTitle')} label={t('blocklist.clear')} danger onconfirm={clear}>
  <p>{t(`log.clearText.${clearing ?? 'files'}`, { name: instance.name || instance.id })}</p>
</ConfirmDialog>

<style>
  .icons {
    width: 30px;
  }

  .time {
    width: 180px;
    white-space: nowrap;
  }

  .written {
    width: 180px;
  }

  .time button {
    font-weight: inherit;
  }

  @media (min-width: 769px) {
    .logger {
      white-space: nowrap;
    }
  }

  .info {
    color: var(--note, var(--acc));
  }

  .warn {
    color: var(--warn);
  }

  .error,
  .fatal {
    color: var(--err);
  }

  .click {
    cursor: pointer;
  }

  .code {
    max-height: 50vh;
    padding: 10px;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel2);
    font-family: monospace;
    white-space: pre-wrap;
  }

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
