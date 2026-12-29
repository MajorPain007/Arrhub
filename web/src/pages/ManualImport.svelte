<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import { onDestroy, type Snippet } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import PathInput from '../components/PathInput.svelte';
  import ScoreCell from '../components/ScoreCell.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { sinceText, sizeText } from '../lib/format.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { awaitCommand, base, commandStatusUrl, newestFirst, type Episode } from '../lib/detail.ts';
  import type { Instance } from '../lib/instances.ts';
  import { assignEpisodes, assignItem, assignSeason, canImport, seasonsOf, selectAll, episodeLabel, defaultImportMode, importCall, manualRows, manualUrl, moveCall, readRecent, type Recent, queueDownloads, queueUrl, unassignedRows, type ImportMode, type ManualRecord, type ManualRow, type Source } from '../lib/manualimport.ts';
  import { read, write } from '../lib/pick.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { ArrType } from '../lib/wanted.ts';

  type Title = { id: number; title: string; path: string };

  let { instance, queued, item, ondone, onscan, footer = $bindable() }: { instance: Instance; queued?: string; item?: number; ondone: () => void; onscan?: (folder: string) => void; footer?: Snippet } = $props();
  let type = $derived(instance.type as ArrType);
  let fixed = $derived<Source | null>(queued ? { downloadId: queued } : item === undefined ? null : type === 'sonarr' ? { seriesId: item } : { movieId: item });
  let recentKey = $derived(`arrhub.import.recent.${instance.id}`);
  let recent = $state<Recent[]>([]);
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
  let listError = $state('');
  let mode = $state<ImportMode>(defaultImportMode());
  let importing = $state(false);
  const leave = new AbortController();
  let latest = 0;

  let chosen = $derived((rows ?? []).filter((r) => r.selected && canImport(type, r)));
  let importable = $derived((rows ?? []).filter((r) => canImport(type, r)).length);
  let titleOf = $derived(new Map(titles.map((t) => [t.id, t])));
  const itemLabel = $derived(t(type === 'sonarr' ? 'act.col.series' : 'act.col.movie'));

  onDestroy(() => {
    leave.abort();
  });

  $effect(() => {
    footer = rows?.length && !scanning ? bar : undefined;
    return () => (footer = undefined);
  });

  $effect(() => {
    recent = readRecent(read(recentKey));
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
      listError = t('import.libraryFailed', { error: messageOf(e) });
    }
  }

  async function loadEpisodes(id: number) {
    if (type !== 'sonarr' || id <= 0 || episodes[id]) return;
    try {
      const list = await request<Episode[]>('GET', `${base(instance.id)}/episode?seriesId=${id}`);
      if (!leave.signal.aborted) episodes[id] = list.sort(newestFirst);
    } catch (e) {
      listError = t('import.episodesFailed', { error: messageOf(e) });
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
      rows = item === undefined ? manualRows(type, raw) : unassignedRows(type, raw);
      for (const id of new Set(rows.map((r) => r.itemId))) void loadEpisodes(id);
    } catch (e) {
      if (mine === latest) {
        rows = null;
        error = t('import.filesFailed', { error: messageOf(e) });
      }
    } finally {
      if (mine === latest) scanning = false;
    }
  }

  function keep(list: Recent[]) {
    recent = list.slice(0, 10);
    write(recentKey, recent);
  }

  function use() {
    folder = folder.trim();
    keep([{ folder, used: new Date().toISOString() }, ...recent.filter((r) => r.folder !== folder)]);
  }

  function scanFolder() {
    use();
    onscan?.(folder);
    void scan({ folder });
  }

  async function moveAll() {
    use();
    importing = true;
    error = '';
    try {
      const call = moveCall(type, instance.id, folder);
      await request(call.method, call.path, call.body);
      ondone();
    } catch (e) {
      error = messageOf(e);
    } finally {
      importing = false;
    }
  }

  const scanDownload = () => download && scan({ downloadId: download });

  function setItem(index: number, id: number) {
    const title = titleOf.get(id);
    rows![index] = assignItem(rows![index], title ?? { id: 0, title: '' });
    void loadEpisodes(id);
  }

  function setSeason(index: number, value: string) {
    rows![index] = assignSeason(rows![index], value === '' ? null : Number(value));
  }

  const seasonText = (n: number) => (n === 0 ? t('lib.specials') : t('lib.seasonN', { n }));

  function setEpisode(index: number, id: number) {
    const e = episodes[rows![index].itemId]?.find((x) => x.id === id);
    rows![index] = assignEpisodes(rows![index], e ? [e] : []);
  }

  async function run() {
    importing = true;
    error = '';
    try {
      const call = importCall(type, instance.id, chosen, fixed ? 'auto' : mode);
      const started = await request<{ id: number }>(call.method, call.path, call.body);
      const end = await awaitCommand(() => request('GET', commandStatusUrl(instance.id, started.id)), 1000, 120, leave.signal);
      if (end.state === 'stopped') return;
      if (end.state === 'failed') throw new Error(t('import.failed', { error: end.message }));
      toast(end.state === 'completed' ? t('import.done', { count: chosen.length }) : t('import.running'), end.state === 'completed');
      mode = defaultImportMode();
      if (fixed) ondone();
      else await scan(source!);
    } catch (e) {
      error = messageOf(e);
    } finally {
      importing = false;
    }
  }
</script>

<div class="page">
  {#if !fixed}
  {#if !source}
    <PathInput base={base(instance.id)} label={t('import.folder')} bind:value={folder} />
    {#if recent.length}
      <table class="list">
        <thead><tr><th>{t('import.folder')}</th><th>{t('import.lastUsed')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
        <tbody>
          {#each recent as r (r.folder)}
            <tr>
              <td data-label={t('import.folder')}><button class="plain" onclick={() => (folder = r.folder)}>{r.folder}</button></td>
              <td data-label={t('import.lastUsed')}>{sinceText(r.used)}</td>
              <td class="end"><button class="btn small danger" title={t('import.forget', { path: r.folder })} aria-label={t('import.forget', { path: r.folder })} onclick={() => keep(recent.filter((x) => x !== r))}><Icon name="close" size={12} /></button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    <div class="big">
      <button class="btn primary" disabled={!folder.trim() || importing} onclick={moveAll}><Icon name="rocket" size={16} />{t('import.moveAuto')}</button>
      <button class="btn primary" disabled={!folder.trim() || scanning} onclick={scanFolder}><Icon name="user" size={16} />{t('import.interactive')}</button>
    </div>
  {#if downloads.length}
    <div class="source">
      <label class="field grow">
        <span>{t('import.orDownload')}</span>
        <select class="input" bind:value={download}>
          <option value="">{t('import.chooseDownload')}</option>
          {#each downloads as d (d.id)}<option value={d.id}>{d.title}</option>{/each}
        </select>
      </label>
      <button class="btn" disabled={scanning || !download} onclick={scanDownload}>{t('import.scanDownload')}</button>
    </div>
  {/if}
  {/if}
  {/if}

  {#if listError}<Notice>{listError}</Notice>{/if}
  {#if error}<Notice>{error}</Notice>{/if}
  {#if error && fixed && !rows && !scanning}<button class="btn" onclick={() => scan(fixed)}>{t('import.retry')}</button>{/if}
  {#if scanning}<Skeleton rows={3} label={t('import.scanning')} />{/if}

  {#if rows && !scanning}
    {#if rows.length === 0}
      <p class="dim">{t(item === undefined ? 'import.none' : 'import.noUnassigned')}</p>
    {:else}
      <table class="list">
        <thead><tr><th></th><th>{t('lib.file')}</th><th>{itemLabel}</th>{#if type === 'sonarr'}<th>{t('lib.season')}</th><th>{t('files.episode')}</th>{/if}<th>{t('act.col.quality')}</th><th>{t('files.language')}</th><th>{t('act.col.score')}</th></tr></thead>
        <tbody>
          {#each rows as r, i (r.path)}
            <tr>
              <td class="end"><input type="checkbox" aria-label={t('act.importItem', { name: r.name })} disabled={!canImport(type, r)} bind:checked={r.selected} /></td>
              <td data-label={t('lib.file')}><div class="wrap">{r.name}<span class="dim small">{r.path} ({sizeText(r.size)})</span>{#each r.rejections as why, n (n)}<span class="why">{why}</span>{/each}</div></td>
              <td data-label={itemLabel}>
                <select class="input" aria-label={t('import.titleFor', { item: itemLabel, name: r.name })} value={r.itemId} onfocus={() => (using = r.path)} onpointerdown={() => (using = r.path)} onchange={(e) => setItem(i, Number(e.currentTarget.value))}>
                  <option value={0}>{t('monitoring.chooseOption')}</option>
                  {#if r.itemId}<option value={r.itemId}>{r.title}</option>{/if}
                  {#if using === r.path}{#each titles as item (item.id)}{#if item.id !== r.itemId}<option value={item.id}>{item.title}</option>{/if}{/each}{/if}
                </select>
              </td>
              {#if type === 'sonarr'}
                <td class="se" data-label={t('lib.season')}>
                  <select class="input" aria-label={t('import.seasonFor', { name: r.name })} value={r.season ?? ''} onchange={(e) => setSeason(i, e.currentTarget.value)} disabled={!r.itemId}>
                    <option value="">{t('monitoring.chooseOption')}</option>
                    {#if r.season !== null && !seasonsOf(episodes[r.itemId] ?? []).includes(r.season)}<option value={r.season}>{seasonText(r.season)}</option>{/if}
                    {#each seasonsOf(episodes[r.itemId] ?? []) as n (n)}<option value={n}>{seasonText(n)}</option>{/each}
                  </select>
                </td>
                <td class="ep" data-label={t('files.episode')}>
                  <select class="input" aria-label={t('import.episodeFor', { name: r.name })} value={r.episodeIds.length === 1 ? r.episodeIds[0] : 0} onchange={(e) => setEpisode(i, Number(e.currentTarget.value))} disabled={!r.itemId || r.season === null}>
                    <option value={0}>{r.episodeIds.length > 1 ? r.episode : t('monitoring.chooseOption')}</option>
                    {#each (episodes[r.itemId] ?? []).filter((ep) => ep.seasonNumber === r.season) as ep (ep.id)}<option value={ep.id}>{episodeLabel([ep])} {ep.title}</option>{/each}
                  </select>
                </td>
              {/if}
              <td data-label={t('act.col.quality')}><span class="badge">{r.qualityName}</span></td>
              <td data-label={t('files.language')}>{r.language}</td>
              <td data-label={t('act.col.score')}><ScoreCell score={r.score} formats={r.formats} /></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
</div>

{#snippet bar()}
  <div class="bottom">
    <label class="all">
      <input type="checkbox" checked={importable > 0 && chosen.length === importable} indeterminate={chosen.length > 0 && chosen.length < importable} disabled={importable === 0} onchange={(e) => (rows = selectAll(type, rows!, e.currentTarget.checked))} />
      {t('act.selectAll')}
    </label>
    <div class="go">
      {#if !fixed}
        <label class="field">
          <span>{t('import.mode')}</span>
          <select class="input" bind:value={mode}>
            <option value="copy">{t('import.copy')}</option>
            <option value="move">{t('import.move')}</option>
          </select>
        </label>
      {/if}
      <button class="btn primary" disabled={importing || chosen.length === 0} onclick={run}>{t('import.importCount', { count: chosen.length })}</button>
    </div>
  </div>
{/snippet}

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    max-width: 1440px;
  }

  .source {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--s2);
  }


  .big {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    margin-top: 20px;
  }

  .big .btn {
    width: 300px;
    max-width: 100%;
  }

  .plain {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .bottom {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: flex-end;
    gap: var(--s2);
  }

  .all,
  .go {
    display: flex;
    gap: var(--s2);
  }

  .all {
    align-items: center;
    min-height: var(--tap);
    margin-right: auto;
  }

  .go {
    align-items: flex-end;
  }


  .source .field,
  .go .field {
    margin: 0;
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

    .bottom {
      padding-left: calc(1px + var(--s2));
    }

    td select {
      width: 100%;
      min-width: 110px;
    }

    .se select {
      min-width: 90px;
    }

    .ep select {
      min-width: 170px;
    }
  }

  .small {
    font-size: var(--fs-s);
  }

  .why {
    color: var(--err);
    font-size: var(--fs-s);
  }


  @media (max-width: 768px) {
    td select {
      min-width: 0;
      max-width: 100%;
    }
  }
</style>