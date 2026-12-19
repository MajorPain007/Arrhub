<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import { onDestroy } from 'svelte';
  import Notice from '../components/Notice.svelte';
  import ScoreCell from '../components/ScoreCell.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { sizeText } from '../lib/format.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { awaitCommand, base, commandStatusUrl, newestFirst, type Episode } from '../lib/detail.ts';
  import type { Instance } from '../lib/instances.ts';
  import { assignEpisodes, assignItem, assignSeason, canImport, seasonsOf, selectAll, episodeLabel, defaultImportMode, importCall, manualRows, manualUrl, queueDownloads, queueUrl, type ImportMode, type ManualRecord, type ManualRow, type Source } from '../lib/manualimport.ts';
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
      error = t('import.libraryFailed', { error: messageOf(e) });
    }
  }

  async function loadEpisodes(id: number) {
    if (type !== 'sonarr' || id <= 0 || episodes[id]) return;
    try {
      const list = await request<Episode[]>('GET', `${base(instance.id)}/episode?seriesId=${id}`);
      if (!leave.signal.aborted) episodes[id] = list.sort(newestFirst);
    } catch (e) {
      error = t('import.episodesFailed', { error: messageOf(e) });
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
        error = t('import.filesFailed', { error: messageOf(e) });
      }
    } finally {
      if (mine === latest) scanning = false;
    }
  }

  const scanFolder = () => folder.trim() && scan({ folder: folder.trim() });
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
      if (fixed) ondone?.();
      else await scan(source!);
    } catch (e) {
      error = messageOf(e);
    } finally {
      importing = false;
    }
  }
  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));
</script>

{#if !fixed}
  <Toolbar label={t('menu.activity')} {segments} />
{/if}

<div class="page">
  {#if !fixed}
  <form class="source" onsubmit={(e) => (e.preventDefault(), scanFolder())}>
    <label class="field grow">
      <span>{t('import.folderIn', { name: instance.name || instance.id })}</span>
      <input class="input" placeholder={t('import.folderExample')} bind:value={folder} />
    </label>
    <button class="btn primary" disabled={scanning || !folder.trim()}>{t('import.scanFolder')}</button>
  </form>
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

  {#if error}<Notice>{error}</Notice>{/if}
  {#if scanning}<Skeleton rows={3} label={t('import.scanning')} />{/if}

  {#if rows && !scanning}
    {#if rows.length === 0}
      <p class="dim">{t('import.none')}</p>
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
        <tfoot>
          <tr>
            <td colspan={type === 'sonarr' ? 8 : 6}>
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
            </td>
          </tr>
        </tfoot>
      </table>
    {/if}
  {/if}
</div>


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

  tfoot td {
    position: sticky;
    bottom: 0;
    z-index: 1;
    padding: var(--s3);
    border-top: 1px solid var(--line2);
    border-bottom: 0;
    border-radius: 0 0 var(--radius) var(--radius);
    background: var(--glass-bar);
    backdrop-filter: var(--lg-filter);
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
    position: sticky;
    display: flex;
    gap: var(--s2);
  }

  .all {
    left: var(--s3);
    align-items: center;
    min-height: var(--tap);
    margin-right: auto;
  }

  .go {
    right: var(--s3);
    align-items: flex-end;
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

    tfoot,
    tfoot tr {
      display: block;
    }

    tfoot td {
      border: 1px solid var(--line2);
      border-radius: var(--radius);
    }
  }
</style>
