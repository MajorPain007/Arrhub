<script lang="ts">
  import { onDestroy } from 'svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Notice from '../components/Notice.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { sizeText } from '../lib/format.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { awaitCommand, base, commandStatusUrl, newestFirst, type Episode } from '../lib/detail.ts';
  import type { Instance } from '../lib/instances.ts';
  import { assignEpisodes, assignItem, canImport, episodeLabel, defaultImportMode, importCall, manualRows, manualUrl, queueDownloads, queueUrl, type ImportMode, type ManualRecord, type ManualRow, type Source } from '../lib/manualimport.ts';
  import { segmentsOf } from '../lib/menu.ts';
  import { parseHash } from '../lib/router.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { ArrType } from '../lib/wanted.ts';

  type Title = { id: number; title: string; path: string };

  let { instance, fixed, ondone }: { instance: Instance; fixed?: Source; ondone?: () => void } = $props();
  let type = $derived(instance.type as ArrType);
  let folder = $state('');
  let download = $state('');
  let downloads = $state<{ id: string; title: string }[]>([]);
  let titles = $state<Title[]>([]);
  let using = $state('');
  let episodes = $state<Record<number, Episode[]>>({});
  let rows = $state<ManualRow[] | null>(null);
  let source = $state<Source | null>(null);
  let scanning = $state(false);
  let error = $state('');
  let mode = $state<ImportMode>(defaultImportMode());
  let confirming = $state(false);
  const leave = new AbortController();
  let latest = 0;

  let chosen = $derived((rows ?? []).filter((r) => r.selected && canImport(type, r)));
  let titleOf = $derived(new Map(titles.map((t) => [t.id, t])));
  const noun = $derived(type === 'sonarr' ? 'series' : 'movie');

  onDestroy(() => {
    leave.abort();
  });

  $effect(() => {
    void prepare();
    if (fixed) void scan(fixed);
  });

  async function prepare() {
    try {
      const [list, queue] = await Promise.all([request<Title[]>('GET', `${base(instance.id)}/${type === 'sonarr' ? 'series' : 'movie'}`), fixed ? { records: [] } : request<{ records: { downloadId?: string; title: string }[] }>('GET', queueUrl(instance.id))]);
      if (leave.signal.aborted) return;
      titles = list.map((t) => ({ id: t.id, title: t.title, path: t.path })).sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
      downloads = queueDownloads(queue.records);
    } catch (e) {
      error = `The library could not be loaded: ${messageOf(e)}`;
    }
  }

  async function loadEpisodes(id: number) {
    if (type !== 'sonarr' || id <= 0 || episodes[id]) return;
    try {
      const list = await request<Episode[]>('GET', `${base(instance.id)}/episode?seriesId=${id}`);
      if (!leave.signal.aborted) episodes[id] = list.sort(newestFirst);
    } catch (e) {
      error = `The episodes could not be loaded: ${messageOf(e)}`;
    }
  }

  async function scan(next: Source) {
    const mine = ++latest;
    error = '';
    scanning = true;
    source = next;
    try {
      const raw = await request<ManualRecord[]>('GET', manualUrl(instance.id, next));
      if (mine !== latest) return;
      rows = manualRows(type, raw);
      for (const id of new Set(rows.map((r) => r.itemId))) void loadEpisodes(id);
    } catch (e) {
      if (mine === latest) {
        rows = null;
        error = `The files could not be listed: ${messageOf(e)}`;
      }
    } finally {
      if (mine === latest) scanning = false;
    }
  }

  const scanFolder = () => folder.trim() && scan({ folder: folder.trim() });
  const scanDownload = () => download && scan({ downloadId: download });

  function setItem(index: number, id: number) {
    const t = titleOf.get(id);
    rows![index] = assignItem(rows![index], t ?? { id: 0, title: '' });
    void loadEpisodes(id);
  }

  function setEpisode(index: number, id: number) {
    const e = episodes[rows![index].itemId]?.find((x) => x.id === id);
    rows![index] = assignEpisodes(rows![index], e ? [e] : []);
  }

  const target = (r: ManualRow) => `${r.title}${r.episode ? ` ${r.episode}` : ''}`;

  async function run() {
    const call = importCall(type, instance.id, chosen, mode);
    const started = await request<{ id: number }>(call.method, call.path, call.body);
    const end = await awaitCommand(() => request('GET', commandStatusUrl(instance.id, started.id)), 1000, 120, leave.signal);
    if (end.state === 'stopped') return;
    if (end.state === 'failed') throw new Error(`The import failed: ${end.message}`);
    toast(end.state === 'completed' ? `${chosen.length} file${chosen.length === 1 ? '' : 's'} imported` : 'The import is still running, see Activity', end.state === 'completed');
    mode = defaultImportMode();
    if (fixed) ondone?.();
    else await scan(source!);
  }
  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));
</script>

{#if !fixed}
  <Toolbar label="Activity" {segments} />
{/if}

<div class="page">
  {#if !fixed}
  <form class="source" onsubmit={(e) => (e.preventDefault(), scanFolder())}>
    <label class="field grow">
      <span>Folder in {instance.name || instance.id}</span>
      <input class="input" placeholder="/downloads/complete/Show" bind:value={folder} />
    </label>
    <button class="btn primary" disabled={scanning || !folder.trim()}>Scan folder</button>
  </form>
  {#if downloads.length}
    <div class="source">
      <label class="field grow">
        <span>Or a download from the queue</span>
        <select class="input" bind:value={download}>
          <option value="">Choose a download</option>
          {#each downloads as d (d.id)}<option value={d.id}>{d.title}</option>{/each}
        </select>
      </label>
      <button class="btn" disabled={scanning || !download} onclick={scanDownload}>Scan download</button>
    </div>
  {/if}
  {/if}

  {#if error}<Notice>{error}</Notice>{/if}
  {#if scanning}<Skeleton rows={3} label="Scanning…" />{/if}

  {#if rows && !scanning}
    {#if rows.length === 0}
      <p class="dim">No importable files found</p>
    {:else}
      <table class="list">
        <thead><tr><th></th><th>File</th><th>{noun === 'series' ? 'Series' : 'Movie'}</th>{#if type === 'sonarr'}<th>Episode</th>{/if}<th>Quality</th><th>Language</th></tr></thead>
        <tbody>
          {#each rows as r, i (r.path)}
            <tr>
              <td class="end"><input type="checkbox" aria-label="Import {r.name}" disabled={!canImport(type, r)} bind:checked={r.selected} /></td>
              <td data-label="File"><div class="wrap">{r.name}<span class="dim small">{r.path} ({sizeText(r.size)})</span>{#each r.rejections as why, n (n)}<span class="why">{why}</span>{/each}</div></td>
              <td data-label={noun === 'series' ? 'Series' : 'Movie'}>
                <select class="input" aria-label="{noun === 'series' ? 'Series' : 'Movie'} for {r.name}" value={r.itemId} onfocus={() => (using = r.path)} onpointerdown={() => (using = r.path)} onchange={(e) => setItem(i, Number(e.currentTarget.value))}>
                  <option value={0}>Choose…</option>
                  {#if r.itemId}<option value={r.itemId}>{r.title}</option>{/if}
                  {#if using === r.path}{#each titles as t (t.id)}{#if t.id !== r.itemId}<option value={t.id}>{t.title}</option>{/if}{/each}{/if}
                </select>
              </td>
              {#if type === 'sonarr'}
                <td data-label="Episode">
                  <select class="input" aria-label="Episode for {r.name}" value={r.episodeIds.length === 1 ? r.episodeIds[0] : 0} onchange={(e) => setEpisode(i, Number(e.currentTarget.value))} disabled={!r.itemId}>
                    <option value={0}>{r.episodeIds.length > 1 ? r.episode : 'Choose…'}</option>
                    {#each episodes[r.itemId] ?? [] as ep (ep.id)}<option value={ep.id}>{episodeLabel([ep])} {ep.title}</option>{/each}
                  </select>
                </td>
              {/if}
              <td data-label="Quality"><span class="badge">{r.qualityName}</span></td>
              <td data-label="Language">{r.language}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      <div class="source">
        <label class="field">
          <span>Mode</span>
          <select class="input" bind:value={mode}>
            <option value="copy">Copy</option>
            <option value="move">Move</option>
          </select>
        </label>
        <button class="btn primary" disabled={chosen.length === 0} onclick={() => (confirming = true)}>Import {chosen.length} file{chosen.length === 1 ? '' : 's'}…</button>
      </div>
    {/if}
  {/if}
</div>

<ConfirmDialog bind:open={confirming} title="Import {chosen.length} file{chosen.length === 1 ? '' : 's'}?" label="{mode === 'move' ? 'Move' : 'Copy'} {chosen.length} file{chosen.length === 1 ? '' : 's'}" danger={mode === 'move'} onconfirm={run}>
  <p>
    {#if mode === 'move'}<strong>Move</strong>: the files leave their folder and are not kept there.{:else}<strong>Copy</strong>: the files stay in their folder.{/if}
  </p>
  <ul class="steps">
    {#each chosen as r (r.path)}
      <li><span class="dim">{r.path}</span> → <strong>{target(r)}</strong><span class="dim">{' in '}{titleOf.get(r.itemId)?.path ?? ''}</span></li>
    {/each}
  </ul>
</ConfirmDialog>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    max-width: 1300px;
  }

  .source {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--s2);
  }

  .grow {
    flex: 1 1 260px;
  }

  .wrap {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  @media (min-width: 769px) {
    .list th,
    .list td {
      padding-inline: var(--s2);
    }

    .wrap {
      min-width: 140px;
    }

    td select {
      width: 160px;
    }
  }

  .small {
    font-size: var(--fs-s);
  }

  .why {
    color: var(--err);
    font-size: var(--fs-s);
  }

  .steps {
    margin: 0 0 var(--s3);
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    overflow-wrap: anywhere;
  }

  td select {
    min-width: 0;
    max-width: 100%;
  }
</style>
