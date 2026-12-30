<script lang="ts">
  import { untrack } from 'svelte';
  import { t } from '../lib/i18n.ts';
  import Dialog from './Dialog.svelte';
  import Loading from './Loading.svelte';
  import Notice from './Notice.svelte';
  import SortHead from './SortHead.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { base } from '../lib/detail.ts';
  import { languageChoices, presetOf, qualityChoices, withRevision } from '../lib/files.ts';
  import { releaseTypes, spread, type Change, type EpisodeRef, type Field, type ManualRow, type Title } from '../lib/manualimport.ts';
  import { picker } from '../lib/picker.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { open = $bindable(false), field, modal, type, instance, rows, bulk, onpick }: { open?: boolean; field: Field; modal: string; type: ArrType; instance: string; rows: ManualRow[]; bulk: boolean; onpick: (changes: Change[]) => void } = $props();

  let loading = $state(false);
  let error = $state('');
  let filter = $state('');
  let titles = $state<Title[]>([]);
  let seasons = $state<number[]>([]);
  let episodes = $state<EpisodeRef[]>([]);
  let up = $state(true);
  let options = $state<{ id: number; name: string }[]>([]);
  let qualities = $state<ReturnType<typeof qualityChoices>>([]);
  let picked = $state<number[]>([]);
  let quality = $state('');
  let proper = $state(false);
  let real = $state(false);
  let text = $state('');
  let kind = $state('unknown');

  const pick = picker<number>();
  const first = (input: HTMLElement) => void (input.autofocus = true);
  const get = <T,>(path: string) => request<T>('GET', `${base(instance)}/${path}`);

  let name = $derived(t(field === 'item' ? `manual.pick.item.${type}` : `manual.pick.${field}`));
  let needle = $derived(filter.trim().toLowerCase());
  let found = $derived(titles.filter((x) => x.title.toLowerCase().includes(needle) || String(type === 'sonarr' ? x.tvdbId : x.tmdbId).includes(needle) || x.imdbId?.includes(needle)));
  let anime = $derived(rows[0]?.item?.seriesType === 'anime');
  let listed = $derived(episodes.filter((e) => e.title?.toLowerCase().includes(needle) || e.episodeNumber === Number(needle)).sort((a, b) => (up ? 1 : -1) * (a.episodeNumber - b.episodeNumber)));
  let ready = $derived(field === 'episodes' ? picked.length > 0 && picked.length % rows.length === 0 : !loading && !error);

  $effect(() => {
    if (open) untrack(() => void load());
  });

  async function load() {
    const [row] = rows;
    const preset = presetOf(rows);
    filter = error = '';
    picked = [];
    up = loading = true;
    try {
      if (field === 'item') titles = (await get<Title[]>(type === 'sonarr' ? 'series' : 'movie')).sort((a, b) => (a.sortTitle ?? a.title).localeCompare(b.sortTitle ?? b.title));
      if (field === 'season') seasons = (await get<{ seasons: { seasonNumber: number }[] }>(`series/${row.item!.id}`)).seasons.map((s) => s.seasonNumber).reverse();
      if (field === 'episodes') episodes = await get<EpisodeRef[]>(`episode?seriesId=${row.item!.id}&seasonNumber=${row.season}`);
      if (field === 'languages') {
        options = languageChoices(await get('language'));
        picked = bulk ? [0] : preset.languages;
      }
      if (field === 'indexerFlags') {
        options = await get('indexerflag');
        picked = bulk ? [] : options.filter((o) => (row.indexerFlags & o.id) === o.id).map((o) => o.id);
      }
      if (field === 'quality') {
        qualities = qualityChoices(await get('qualitydefinition'));
        quality = bulk ? '0' : preset.quality;
        proper = !bulk && preset.proper;
        real = !bulk && preset.real;
      }
      if (field === 'releaseGroup') text = bulk ? '' : row.releaseGroup;
      if (field === 'releaseType') kind = bulk ? 'unknown' : row.releaseType;
    } catch (e) {
      error = messageOf(e);
    } finally {
      loading = false;
    }
  }

  function give(change: Change | Change[]) {
    onpick(Array.isArray(change) ? change : rows.map(() => change));
    open = false;
  }

  const results: Partial<Record<Field, () => Change | Change[]>> = {
    episodes: () => spread(rows.length, episodes.filter((e) => picked.includes(e.id))).map((list) => ({ episodes: list })),
    languages: () => ({ languages: options.filter((o) => picked.includes(o.id)) }),
    indexerFlags: () => ({ indexerFlags: picked.reduce((sum, id) => sum | id, 0) }),
    quality: () => ({ quality: withRevision(qualities.find((q) => q.key === quality)!.value, proper, real) }),
    releaseGroup: () => ({ releaseGroup: text }),
    releaseType: () => ({ releaseType: kind }),
  };

  const choose = (id: number, shift: boolean) => (picked = pick(picked, listed.map((e) => e.id), id, shift));
</script>

<Dialog bind:open title="{modal} - {name}">
  {#if field === 'item' || field === 'episodes'}
    <input class="input filter" use:first aria-label={name} placeholder={t(field === 'item' ? `manual.filter.${type}` : 'manual.filter.episodes')} bind:value={filter} />
  {/if}
  {#if loading}
    <Loading />
  {:else if error}
    <Notice>{error}</Notice>
  {:else if field === 'item'}
    <div class="picks list">
      {#each found as x (x.id)}<button type="button" onclick={() => give({ item: x })}><span class="title">{x.title}</span><span>{x.year}</span><span class="badge">{type === 'sonarr' ? x.tvdbId : x.tmdbId}</span>{#if x.imdbId}<span class="badge">{x.imdbId}</span>{/if}</button>{/each}
    </div>
  {:else if field === 'season'}
    <div class="picks list">
      {#each seasons as n (n)}<button type="button" onclick={() => give({ season: n })}>{n === 0 ? t('lib.specials') : t('lib.seasonN', { n })}</button>{/each}
    </div>
  {:else if field === 'episodes'}
    {#if episodes.length}
      <table class="episodes">
        <thead><tr><th class="pick"><input type="checkbox" aria-label={t('act.selectAll')} checked={picked.length === episodes.length} indeterminate={picked.length > 0 && picked.length < episodes.length} onchange={(e) => (picked = e.currentTarget.checked ? episodes.map((x) => x.id) : [])} /></th><SortHead by="number" label="#" sort="number" ascending={up} onsort={() => (up = !up)} /><th>{t('lib.col.title')}</th><th>{t('parse.airDate')}</th></tr></thead>
        <tbody>
          {#each listed as e (e.id)}
            <tr onclick={(ev) => ev.target instanceof HTMLInputElement || choose(e.id, ev.shiftKey)}>
              <td class="pick"><input type="checkbox" aria-label="{e.episodeNumber} {e.title}" checked={picked.includes(e.id)} onclick={(ev) => choose(e.id, ev.shiftKey)} /></td>
              <td>{e.episodeNumber}{anime && e.absoluteEpisodeNumber ? ` (${e.absoluteEpisodeNumber})` : ''}</td><td>{e.title}</td><td>{e.airDate}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}<p>{t('manual.noEpisodes')}</p>{/if}
  {:else if field === 'languages' || field === 'indexerFlags'}
    <div class="choices" role="group" aria-label={name}>
      {#each options as o (o.id)}<label class="check"><input type="checkbox" value={o.id} bind:group={picked} />{o.name}</label>{/each}
    </div>
  {:else if field === 'quality'}
    <label class="field"><span>{t('act.col.quality')}</span><select class="input" bind:value={quality}>{#each qualities as q (q.key)}<option value={q.key}>{q.label}</option>{/each}</select></label>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={proper} />{t('files.proper')}</label></div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={real} />{t('files.real')}</label></div>
  {:else if field === 'releaseGroup'}
    <label class="field"><span>{t('act.col.group')}</span><input class="input" use:first bind:value={text} /></label>
  {:else}
    <label class="field"><span>{t('manual.col.releaseType')}</span><select class="input" bind:value={kind}>{#each releaseTypes as r (r)}<option value={r}>{t(`manual.type.${r}`)}</option>{/each}</select></label>
  {/if}
  <div class="actions">
    {#if field === 'episodes'}<span class="left details">{rows.length === 1 ? rows[0].name : t('manual.files', { selectedCount: rows.length })}</span>{/if}
    <button type="button" class="btn" onclick={() => (open = false)}>{t('common.cancel')}</button>
    {#if results[field]}<button type="button" class="btn primary" disabled={!ready} onclick={() => give(results[field]!())}>{t(field === 'languages' ? 'manual.setLanguages' : `manual.pick.${field as 'episodes'}`)}</button>{/if}
  </div>
</Dialog>

<style>
  .filter {
    width: 100%;
    margin-bottom: var(--s3);
  }

  .picks button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 38px;
    padding: 8px;
    border: 0;
    border-bottom: 1px solid var(--line2);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    content-visibility: auto;
    contain-intrinsic-size: auto 38px;
  }

  .picks button:hover,
  .episodes tbody tr:hover {
    background: var(--panel2);
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .episodes {
    width: 100%;
    border-collapse: collapse;
  }

  .episodes :is(th, td) {
    padding: 8px;
    border-bottom: 1px solid var(--line2);
    text-align: left;
  }

  .episodes tbody tr {
    cursor: pointer;
  }

  .pick {
    width: 40px;
  }

  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: var(--s2);
  }

  .details {
    overflow-wrap: anywhere;
  }

  @media (max-width: 768px) {
    .episodes :is(th, td) {
      padding: 8px 4px;
      overflow-wrap: anywhere;
    }
  }
</style>
