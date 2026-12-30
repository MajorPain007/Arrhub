<script lang="ts">
  import { untrack } from 'svelte';
  import AddDialog from '../components/AddDialog.svelte';
  import BulkBar from '../components/BulkBar.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Dialog from '../components/Dialog.svelte';
  import Empty from '../components/Empty.svelte';
  import Icon from '../components/Icon.svelte';
  import Menu from '../components/Menu.svelte';
  import MenuItem from '../components/MenuItem.svelte';
  import Notice from '../components/Notice.svelte';
  import Popover from '../components/Popover.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import SortHead from '../components/SortHead.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { picker } from '../lib/picker.ts';
  import { posterUrl, send } from '../lib/activity.ts';
  import { addUrls, availabilities, hostedPoster, lookupResults, monitorLabel, movieMonitors, type Folder } from '../lib/add.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { libraryByTmdb } from '../lib/collections.ts';
  import { addAllCall, discoverFilterLabel, discoverFilters, discoverShows, discoverSorts, discoverUrl, discoverViews, excludeCall, filterSuggestions, keptDiscover, sortSuggestions, suggestionOf, type DiscoverAdd, type DiscoverSort, type Suggestion } from '../lib/discover.ts';
  import { linksOf, stateText } from '../lib/facts.ts';
  import { numberText, shortDateText } from '../lib/format.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { posterSizes, type Named, type PosterSize } from '../lib/library.ts';
  import { detailHref } from '../lib/router.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance }: { instance: Instance } = $props();
  const urls = $derived(addUrls('radarr', instance.id));
  const key = untrack(() => `arrhub.discover.${instance.id}`);
  let kept = $state(keptDiscover(localStorage.getItem(key)));
  let raw = $state<Record<string, unknown>[] | null>(null);
  let ids = $state(new Map<number, number>());
  let error = $state('');
  let picked = $state<Suggestion | null>(null);
  let open = $state(false);
  let optioning = $state(false);
  let excluding = $state(false);
  let doomed = $state<Suggestion[]>([]);
  let chosen = $state<string[]>([]);
  let folders = $state<Folder[]>([]);
  let profiles = $state<Named[]>([]);
  let busy = $state(false);
  let form = $state<DiscoverAdd>({ movieMonitor: 'movieOnly', profile: 0, availability: 'released', rootFolder: '', search: true });

  let all = $derived(lookupResults('radarr', raw ?? [], instance.id).map(suggestionOf));
  let shown = $derived(sortSuggestions(filterSuggestions(all, kept.filter), kept.sort, kept.down));
  let selected = $derived(shown.filter((s) => chosen.includes(s.key)));
  let every = $derived(shown.length > 0 && selected.length === shown.length);
  let width = $derived(posterSizes[kept.options.size as PosterSize]);

  const posterOf = (s: Suggestion) => {
    const id = ids.get(Number(s.key));
    return id ? posterUrl({ instance: instance.id, movieId: id }) : hostedPoster(s.raw.images);
  };

  function keep(change: Partial<typeof kept>) {
    kept = { ...kept, ...change };
    localStorage.setItem(key, JSON.stringify(kept));
  }

  const setOption = (change: Partial<typeof kept.options>) => keep({ options: { ...kept.options, ...change } });
  const sortBy = (sort: DiscoverSort) => keep({ sort, down: kept.sort === sort ? !kept.down : false });

  async function load() {
    const { recommendations, trending, popular } = kept.options;
    try {
      const [found, library, f, p] = await Promise.all([
        request<Record<string, unknown>[]>('GET', discoverUrl(instance.id, { recommendations, trending, popular })),
        request<{ id: number; tmdbId: number }[]>('GET', urls.create),
        request<Folder[]>('GET', urls.rootFolders),
        request<Named[]>('GET', urls.profiles),
      ]);
      raw = found;
      ids = libraryByTmdb(library);
      folders = f;
      profiles = p;
      form.rootFolder ||= f[0]?.path ?? '';
      form.profile ||= p[0]?.id ?? 0;
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  $effect(() => {
    void load();
  });

  const range = picker<string>();
  const toggle = (k: string, shift: boolean) => (chosen = range(chosen, shown.map((s) => s.key), k, shift));

  function choose(s: Suggestion) {
    picked = s;
    open = true;
  }

  type Face = 'poster' | 'title' | 'overview';

  function askExclude(list: Suggestion[]) {
    doomed = list;
    excluding = true;
  }

  async function exclude() {
    await send(excludeCall(instance.id, doomed));
    toast(t('discover.nowExcluded'));
    chosen = [];
    await load();
  }

  async function addAll() {
    busy = true;
    try {
      await send(addAllCall(instance.id, selected, form));
      toast(t('discover.added'));
      chosen = [];
      await load();
    } catch (e) {
      toast(messageOf(e));
    } finally {
      busy = false;
    }
  }
</script>

<Toolbar
  label={t('menu.discover')}
  actions={[
    { label: t('discover.refresh'), icon: 'refresh', onclick: load },
    { label: t(every ? 'library.unselectAll' : 'library.selectAll'), icon: 'selectAll', disabled: !shown.length, onclick: () => (chosen = every ? [] : shown.map((s) => s.key)) },
    { label: t('calendar.options'), icon: 'posters', end: true, onclick: () => (optioning = true) },
  ]}
>
  <Menu label={t('calendar.view')} icon="view" iconly>
    {#each discoverViews as v (v)}<MenuItem label={t(`lib.view.${v}`)} on={kept.view === v} onclick={() => keep({ view: v })} />{/each}
  </Menu>
  <Menu label={t('library.sort')} icon="sort" iconly>
    {#each discoverSorts as s (s)}<MenuItem label={t(`discover.sort.${s}`)} on={kept.sort === s} order={kept.down ? 'desc' : 'asc'} onclick={() => sortBy(s)} />{/each}
  </Menu>
  <Menu label={t('wanted.filter')} icon="filter" iconly active={kept.filter !== 'all'}>
    {#each discoverFilters as f (f)}<MenuItem label={discoverFilterLabel(f)} on={kept.filter === f} onclick={() => keep({ filter: f })} />{/each}
  </Menu>
</Toolbar>

{#snippet pick(s: Suggestion)}
  <input class="pick" type="checkbox" checked={chosen.includes(s.key)} aria-label={t('library.selectOf', { title: s.title })} onclick={(e) => toggle(s.key, e.shiftKey)} />
{/snippet}

{#snippet opener(s: Suggestion, inner: Face)}
  {@const id = ids.get(Number(s.key))}
  {#if id}
    <a href={detailHref(instance.id, id)} aria-label={s.title}>{@render face(s, inner)}</a>
  {:else}
    <button type="button" aria-label="{t('add.add')}: {s.title}" onclick={() => choose(s)}>{@render face(s, inner)}</button>
  {/if}
{/snippet}

{#snippet face(s: Suggestion, inner: Face)}
  {#if inner === 'poster'}<Poster src={posterOf(s)} title={s.title} caption />{:else}{s[inner]}{/if}
{/snippet}

{#snippet states(s: Suggestion)}
  {#if s.existing}<span class="ok" title={t('add.inLibrary')}><Icon name="done" size={18} /></span>{/if}
  {#if s.excluded}<span class="err" title={t('discover.excluded')}><Icon name="excluded" size={18} /></span>{/if}
{/snippet}

{#snippet tools(s: Suggestion)}
  <span class="tools">
    <Popover label={t('detail.links')} title={t('detail.links')}>
      {#snippet trigger()}<Icon name="link" size={12} />{/snippet}
      {#each linksOf('radarr', s.raw) as l (l.url)}<a class="badge" href={l.url} target="_blank" rel="noopener noreferrer">{l.name}</a>{/each}
    </Popover>
    {#if !s.excluded}<button type="button" title={t('discover.exclude')} aria-label="{t('discover.exclude')}: {s.title}" onclick={() => askExclude([s])}><Icon name="close" size={12} /></button>{/if}
  </span>
{/snippet}

<div class="page">
  {#if error}<Notice>{t('discover.failed', { error })}</Notice>{/if}
  {#if raw === null && !error}<Skeleton rows={3} label={t('discover.loading')} />{/if}
  {#if raw && shown.length === 0}<Empty icon="inbox" text={t('discover.empty')} />{/if}

  {#if kept.view === 'overview'}
    {#each shown as s (s.key)}
      <article class="row">
        <div class="art" style:width="{width}px">{@render pick(s)}{@render opener(s, 'poster')}</div>
        <div class="body">
          <h3>{@render opener(s, 'title')}{@render states(s)}{@render tools(s)}</h3>
          <p class="tags">
            {#if s.recommended}<span class="badge info">{t('discover.recommended')}</span>{/if}
            {#if s.popular}<span class="badge info">{t('discover.popular')}</span>{/if}
            {#if s.trending}<span class="badge info">{t('discover.trending')}</span>{/if}
          </p>
          <div class="cols">
            <div class="overview">{@render opener(s, 'overview')}</div>
            <ul>
              {#if kept.options.year && s.year}<li title={t('discover.sort.year')}><Icon name="calendar" size={14} />{s.year}</li>{/if}
              {#if kept.options.studio && s.studio}<li title={t('discover.sort.studio')}><Icon name="studio" size={14} />{s.studio}</li>{/if}
              {#if kept.options.genres && s.genres.length}<li title={t('discover.genres')}><Icon name="genres" size={14} />{s.genres.slice(0, 2).join(', ')}</li>{/if}
              {#if kept.options.tmdb && s.ratings.tmdb}<li title={t('discover.show.tmdb')}><Icon name="heart" size={14} />{numberText(s.ratings.tmdb * 10, 0)}%</li>{/if}
              {#if kept.options.imdb && s.ratings.imdb}<li title={t('discover.show.imdb')}><Icon name="heart" size={14} />{numberText(s.ratings.imdb)}</li>{/if}
              {#if kept.options.tomato && s.ratings.tomato}<li title={t('discover.show.tomato')}><Icon name="heart" size={14} />{numberText(s.ratings.tomato, 0)}%</li>{/if}
            </ul>
          </div>
        </div>
      </article>
    {/each}
  {:else if kept.view === 'grid'}
    <div class="posters" style:--tile="{width}px">
      {#each shown as s (s.key)}
        <article class="art">
          {@render pick(s)}{@render opener(s, 'poster')}
          <p title={s.title}>{s.title}</p>
          {#if kept.options.year && s.year}<p>{s.year}</p>{/if}
          {#if kept.options.studio && s.studio}<p title={s.studio}>{s.studio}</p>{/if}
          {#if kept.options.certification && s.certification}<p>{s.certification}</p>{/if}
          {#if kept.options.tmdb && s.ratings.tmdb}<p>{numberText(s.ratings.tmdb * 10, 0)}%</p>{/if}
        </article>
      {/each}
    </div>
  {:else if shown.length}
    <div class="scrollx">
      <table class="list">
        <thead>
          <tr>
            <th class="tick"><input type="checkbox" checked={every} aria-label={t('files.selectAll')} onchange={() => (chosen = every ? [] : shown.map((s) => s.key))} /></th>
            <th class="tick"></th>
            {#each ['title', 'studio', 'cinemas', 'digital', 'certification'] as const as c (c)}<SortHead label={t(`discover.sort.${c}`)} by={c} sort={kept.sort} ascending={!kept.down} onsort={(k) => sortBy(k as DiscoverSort)} />{/each}
            <th>{t('discover.genres')}</th>
            <th class="tick"></th>
          </tr>
        </thead>
        <tbody>
          {#each shown as s (s.key)}
            <tr>
              <td class="tick"><input type="checkbox" checked={chosen.includes(s.key)} aria-label={t('library.selectOf', { title: s.title })} onclick={(e) => toggle(s.key, e.shiftKey)} /></td>
              <td class="tick">{@render states(s)}</td>
              <td data-label={t('discover.sort.title')}>{@render opener(s, 'title')}</td>
              <td data-label={t('discover.sort.studio')}>{s.studio}</td>
              <td data-label={t('discover.sort.cinemas')}>{shortDateText(String(s.raw.inCinemas ?? ''))}</td>
              <td data-label={t('discover.sort.digital')}>{shortDateText(String(s.raw.digitalRelease ?? ''))}</td>
              <td data-label={t('discover.sort.certification')}>{s.certification}</td>
              <td data-label={t('discover.genres')}>{s.genres.join(', ')}</td>
              <td class="tick">{@render tools(s)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>

{#if raw}
  <BulkBar label={t('library.selection')}>
    <label>{t('discover.monitor')}<select class="input" disabled={!selected.length} bind:value={form.movieMonitor}>{#each movieMonitors as m (m)}<option value={m}>{monitorLabel(m)}</option>{/each}</select></label>
    <label>{t('lib.col.profile')}<select class="input" disabled={!selected.length} bind:value={form.profile}>{#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
    <label>{t('lib.col.minAvailability')}<select class="input" disabled={!selected.length} bind:value={form.availability}>{#each availabilities as a (a)}<option value={a}>{stateText(a)}</option>{/each}</select></label>
    <label>{t('add.rootFolder')}<select class="input" disabled={!selected.length} bind:value={form.rootFolder}>{#each folders as f (f.id)}<option value={f.path}>{f.path}</option>{/each}</select></label>
    <label>{t('discover.searchOnAdd')}<input type="checkbox" disabled={!selected.length} bind:checked={form.search} /></label>
    <div class="end">
      {t('discover.selected', { count: selected.length })}
      <span>
        <button class="btn primary" disabled={!selected.length || !form.rootFolder || busy} onclick={addAll}>{t('discover.add')}</button>
        <button class="btn danger" disabled={!selected.length || busy} onclick={() => askExclude(selected)}>{t('discover.exclude')}</button>
      </span>
    </div>
  </BulkBar>
{/if}

<AddDialog bind:open {instance} result={picked} />

<ConfirmDialog bind:open={excluding} title={t('discover.exclude')} label={t('discover.exclude')} danger onconfirm={exclude}>
  <p>{t('discover.excludeAsk', { 0: doomed.length === 1 ? doomed[0].title : t('discover.selected', { count: doomed.length }), appName: instance.name })}</p>
</ConfirmDialog>

<Dialog bind:open={optioning} title={t(kept.view === 'overview' ? 'discover.options' : kept.view === 'grid' ? 'discover.posterOptions' : 'library.tableOptions')}>
  {#each [['recommendations', 'includeRecommendations'], ['trending', 'includeTrending'], ['popular', 'includePopular']] as const as [k, name] (k)}
    <div class="field slim">
      <label class="check"><input type="checkbox" checked={kept.options[k]} onchange={(e) => (setOption({ [k]: e.currentTarget.checked }), load())} />{t(`discover.${name}`, { appName: instance.name })}</label>
      <small class="dim">{t(`discover.${name}Help`, { appName: instance.name })}</small>
    </div>
  {/each}
  {#if kept.view !== 'table'}
    <label class="field slim">
      <span>{t('lib.posterSize')}</span>
      <select class="input" value={kept.options.size} onchange={(e) => setOption({ size: e.currentTarget.value })}>
        {#each ['small', 'medium', 'large'] as const as s (s)}<option value={s}>{t(`lib.poster.${s}`)}</option>{/each}
      </select>
    </label>
    {#each discoverShows as k (k)}
      <div class="field slim"><label class="check"><input type="checkbox" checked={kept.options[k]} onchange={(e) => setOption({ [k]: e.currentTarget.checked })} />{t(`discover.show.${k}`)}</label></div>
    {/each}
  {/if}
  <div class="actions"><button class="btn" onclick={() => (optioning = false)}>{t('common.close')}</button></div>
</Dialog>

<style>
  .page :is(a, button) {
    color: inherit;
    text-decoration: none;
  }

  .art > button,
  .art > a,
  h3 > button,
  .overview > button,
  td > button,
  .tools > button {
    display: inline-block;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .art > button,
  .art > a {
    display: block;
    width: 100%;
  }

  .row {
    display: flex;
    gap: 10px;
    margin-bottom: 10px;
  }

  .art {
    position: relative;
    flex: none;
  }

  .pick {
    position: absolute;
    top: 6px;
    left: 5px;
    z-index: 2;
    margin: 0;
  }

  .body {
    flex: 1;
    min-width: 0;
  }

  h3 {
    display: flex;
    gap: 10px;
    align-items: center;
    margin: 0;
    font-size: 30px;
    font-weight: 300;
    line-height: 36px;
  }

  .tools > button {
    margin: -5px -6px;
    padding: 5px 6px;
  }

  .tools {
    display: inline-flex;
    gap: 9px;
    align-items: center;
    margin-left: auto;
    padding-right: 20px;
    font-size: var(--fs-m);
  }

  .tags {
    display: flex;
    gap: 4px;
    min-height: 15px;
    margin: 3px 2px 6px;
  }

  .cols {
    display: flex;
    gap: 24px;
  }

  h3 > :is(a, button) {
    flex: 1;
    min-width: 0;
  }

  .overview {
    flex: 1;
    min-width: 0;
  }

  .overview > :is(a, button) {
    display: -webkit-box;
    overflow: hidden;
    -webkit-line-clamp: 5;
    line-clamp: 5;
    -webkit-box-orient: vertical;
  }

  .cols ul {
    flex: none;
    width: 246px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .cols li {
    display: flex;
    gap: 9px;
    align-items: center;
    height: 25.4px;
    overflow: hidden;
    white-space: nowrap;
  }

  .cols li > :global(svg) {
    flex: none;
    width: 25px;
  }

  .posters {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--tile), 1fr));
    gap: 20px;
  }

  .posters p {
    margin: 0;
    overflow: hidden;
    font-size: 12px;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ok {
    color: var(--ok);
  }

  .err {
    color: var(--err);
  }

  .tick {
    width: 40px;
  }

  @media (max-width: 768px) {
    .art {
      max-width: 90px;
    }

    h3 {
      flex-wrap: wrap;
      font-size: 20px;
      line-height: 1.3;
    }

    .cols {
      flex-direction: column;
      gap: 6px;
    }

    .overview {
      -webkit-line-clamp: 3;
      line-clamp: 3;
    }

    .posters .art {
      max-width: none;
    }
  }
</style>
