<script lang="ts">
  import { untrack } from 'svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { saveFile } from '../lib/save.ts';
  import { filterRows } from '../lib/logs.ts';
  import { poll } from '../lib/poll.ts';
  import { apiBase, clearCall, logFilePath, logFilesPath, logPagePath, tailLines, whenText, type LogClear } from '../lib/system.ts';

  type LogFile = { id: number; filename: string; lastWriteTime: string };
  type Row = { id: number; time: string; level: string; logger: string; message: string };

  const maxLines = 2000;
  const levels = ['', 'debug', 'info', 'warn', 'error', 'fatal'];

  let { instance }: { instance: Instance } = $props();
  let base = $derived(apiBase(instance.id, instance.type));

  let mode = $state<'files' | 'table'>('table');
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

  async function loadFiles() {
    try {
      files = await request<LogFile[]>('GET', logFilesPath(base, updater));
      error = '';
      name = '';
      text = null;
      if (files.length) await open(files[0].filename);
    } catch (e) {
      error = messageOf(e);
    }
  }

  async function open(file: string) {
    name = file;
    text = null;
    busy = true;
    try {
      text = tailLines(await request<string>('GET', logFilePath(base, file, updater)), maxLines);
      error = '';
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function loadRows() {
    busy = true;
    try {
      const res = await request<{ records: Row[]; totalRecords: number }>('GET', logPagePath(base, page, level));
      rows = res.records;
      total = res.totalRecords;
      error = '';
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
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
    if (clearing === 'events') await loadRows();
    else await loadFiles();
  }

  function ask(what: LogClear) {
    clearing = what;
    clearOpen = true;
  }

  function show(next: 'files' | 'table') {
    mode = next;
    if (next === 'table' && !rows) void loadRows();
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
</script>

<div class="bar">
  <h2>Logs</h2>
  <div class="actions">
    <button class="btn small" aria-pressed={mode === 'table'} onclick={() => show('table')}>Events</button>
    <button class="btn small" aria-pressed={mode === 'files'} onclick={() => show('files')}>Log Files</button>
  </div>
</div>

{#if error}<Notice>Logs could not be loaded: {error}</Notice>{/if}

{#if mode === 'files'}
  <div class="actions kinds">
    <button class="btn small" aria-pressed={!updater} onclick={() => pickKind(false)}>Application Logs</button>
    <button class="btn small" aria-pressed={updater} onclick={() => pickKind(true)}>Updater Log Files</button>
    <button class="btn small danger" disabled={!files?.length} onclick={() => ask(updater ? 'updater' : 'files')}>Clear Log Files</button>
  </div>
  {#if !files}
    {#if !error}<Skeleton rows={4} label="Loading the log files…" />{/if}
  {:else if files.length === 0}
    <p class="dim">No log files.</p>
  {:else}
    <div class="bar">
      <label class="inline">
        <span class="dim">File</span>
        <select class="input" value={name} onchange={(e) => open(e.currentTarget.value)}>
          {#each files as f (f.id)}<option value={f.filename}>{f.filename} ({whenText(f.lastWriteTime)})</option>{/each}
        </select>
      </label>
      <div class="actions">
        <button class="btn small" disabled={busy} onclick={() => open(name)}>Reload</button>
        <button class="btn small" onclick={download}>Download</button>
      </div>
    </div>
    {#if !text}
      {#if busy}<Skeleton rows={4} label="Loading the log…" />{/if}
    {:else}
      {#if text.dropped}<p class="dim">The last {maxLines} lines are shown, {text.dropped} older lines are left out. Download the file to read all of it.</p>{/if}
      <div class="log" role="textbox" aria-multiline="true" aria-readonly="true" tabindex="0" aria-label="Log file {name}">{text.text}</div>
    {/if}
  {/if}
{:else}
  <div class="bar">
    <label class="inline">
      <span class="dim">Level</span>
      <select class="input" bind:value={level} onchange={() => go(1)}>
        {#each levels as l (l)}<option value={l}>{l || 'all'}</option>{/each}
      </select>
    </label>
    <div class="actions">
      <input class="input" type="search" placeholder="Search this page" aria-label="Search this page" bind:value={term} />
      <label class="check"><input type="checkbox" bind:checked={auto} /> Auto reload</label>
      <button class="btn small" disabled={busy} onclick={loadRows}>Reload</button>
      <button class="btn small danger" disabled={busy || !total} onclick={() => ask('events')}>Clear Events</button>
      <button class="btn small" disabled={busy || page <= 1} onclick={() => go(page - 1)}>Newer</button>
      <span class="dim">Page {page} of {Math.max(1, Math.ceil(total / 50))}</span>
      <button class="btn small" disabled={busy || page * 50 >= total} onclick={() => go(page + 1)}>Older</button>
    </div>
  </div>
  {#if !rows}
    {#if !error}<Skeleton rows={4} label="Loading the log…" />{/if}
  {:else if shown.length === 0}
    <p class="dim">No entries.</p>
  {:else}
    <table class="list">
      <thead><tr><th>Time</th><th>Level</th><th>Source</th><th>Message</th></tr></thead>
      <tbody>
        {#each shown as r (r.id)}
          <tr>
            <td data-label="Time">{whenText(r.time)}</td>
            <td data-label="Level"><span class="badge" class:err={r.level === 'error' || r.level === 'fatal'}>{r.level}</span></td>
            <td data-label="Source" class="msg">{r.logger}</td>
            <td data-label="Message" class="msg">{r.message}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
{/if}

<ConfirmDialog bind:open={clearOpen} title={clearing === 'events' ? 'Clear the events?' : 'Clear the log files?'} label="Clear" danger onconfirm={clear}>
  <p>{clearing === 'events' ? 'All events are removed from the log of' : clearing === 'updater' ? 'The updater log files are deleted from' : 'The log files are deleted from'} {instance.name || instance.id}. This cannot be undone.</p>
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
