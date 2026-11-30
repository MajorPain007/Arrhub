<script module lang="ts">
  import type { LibItem, Named, Tag } from '../lib/library.ts';

  const kept = new Map<string, { items: LibItem[]; profiles: Named[]; tags: Tag[] }>();
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Icon from '../components/Icon.svelte';
  import Menu from '../components/Menu.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import StatusBar from '../components/StatusBar.svelte';
  import { posterUrl, shelfPosterUrl, size, type Call } from '../lib/activity.ts';
  import { addUrls, type Folder } from '../lib/add.ts';
  import { paint, pixels } from '../lib/lowres.ts';
  import { averageRgb, spineOf } from '../lib/spine.ts';
  import { keptThenFresh } from '../lib/kept.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { applyConditions, conditionsOf, filtersKey, fromStored, migrateFilters, parseFilters, removeFilter, sameConditions, saveFilter, toStored, type Conditions, type CustomFilter } from '../lib/filters.ts';
  import { addedDate, bulkDeleteCall, bulkDeleteDefaults, bulkEditCall, clampTile, blurUrl, bannerUrl, factsOf, fanartUrl, holdMs, logoUrl, nextOf, progressOf, storedTile, storedView, views, type View, tileRange, bulkEditDefaults, filterItems, hasChange, jumpTargets, libraryItems, libraryStats, libraryUrls, noFilter, rssSyncCall, sortItems, sortOptions, statsText, statuses, updateAllCall, type BulkChange, type Filter, type SortKey } from '../lib/library.ts';
  import { zoom } from '../lib/zoom.ts';
  import { segmentsOf } from '../lib/menu.ts';
  import { hrefFor, parseHash } from '../lib/router.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { statusBar } from '../lib/status.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { searchAll, type ArrType } from '../lib/wanted.ts';

  const viewKey = 'arrhub.library.view';
  const tileKey = 'arrhub.library.tile';

  let { instance }: { instance: Instance } = $props();
  let type = $derived(instance.type as ArrType);
  let items = $state<LibItem[] | null>(null);
  let profiles = $state<Named[]>([]);
  let tags = $state<Tag[]>([]);
  let error = $state('');
  let filter = $state<Filter>({ ...noFilter });
  let sortKey = $state<SortKey>('title');
  let direction = $state<'asc' | 'desc'>('asc');
  let view = $state<View>(stored());
  let tile = $state(storedTile(readTile(), narrow.on ? 140 : 130));

  let saved = $state<CustomFilter[]>(readFilters());
  let naming = $state(false);
  let draftName = $state('');
  let draftId = $state<string | undefined>();
  let draft = $state<Conditions>(conditionsOf(noFilter));
  let selecting = $state(false);
  let searchingAll = $state(false);
  let selected = $state<number[]>([]);
  let editing = $state(false);
  let deleting = $state(false);
  let folders = $state<Folder[]>([]);
  let foldersError = $state('');
  let monitor = $state<'' | 'yes' | 'no'>('');
  let profile = $state(0);
  let rootFolder = $state('');
  let moveFiles = $state(bulkEditDefaults().moveFiles);
  let tagMode = $state<'' | 'add' | 'remove' | 'replace'>('');
  let tagIds = $state<number[]>([]);
  let exclusion = $state(bulkDeleteDefaults().exclusion);

  let shown = $derived(sortItems(filterItems(items ?? [], filter), sortKey, direction));
  let jumps = $derived(sortKey === 'title' ? jumpTargets(shown) : []);
  let profileName = $derived(new Map(profiles.map((p) => [p.id, p.name])));
  let tagName = $derived(new Map(tags.map((t) => [t.id, t.label])));
  let allShown = $derived(shown.length > 0 && shown.every((i) => selected.includes(i.id)));
  const count = (n: number) => `${n} ${n === 1 ? (type === 'sonarr' ? 'series' : 'movie') : noun}`;
  const noun = $derived(type === 'sonarr' ? 'series' : 'movies');
  const href = (i: LibItem) => hrefFor({ page: 'app', id: instance.id, area: 'library', item: i.id });
  const cover = (i: LibItem) => posterUrl({ instance: instance.id, seriesId: i.id });

  let hires = $derived(tile > 170);
  let logoBad = $state<string[]>([]);
  let sized = $derived(view === 'grid' || view === 'fanart' || view === 'banner' || view === 'glass' || view === 'flip' || view === 'shelf');
  const sizer = { get: () => tile, set: (n: number) => (tile = n) };

  $effect(() => {
    const value = String(clampTile(tile));
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(tileKey, value);
      } catch {}
    }, 300);
    return () => clearTimeout(timer);
  });

  let busy = $state(false);
  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));

  async function run(call: Call, label: string, done: string) {
    busy = true;
    try {
      await request(call.method, call.path, call.body);
      toast(done);
    } catch (e) {
      toast(`${label} could not be started: ${messageOf(e)}`);
    } finally {
      busy = false;
    }
  }

  const searchAllMissing = () => {
    const call = searchAll(type, instance.id, 'missing');
    return request(call.method, call.path, call.body).then(() => toast('Search for missing started'));
  };

  function readFilters(): CustomFilter[] {
    try {
      return parseFilters(localStorage.getItem(filtersKey(type)));
    } catch {
      return [];
    }
  }

  function persist(list: CustomFilter[]) {
    saved = list;
    try {
      localStorage.setItem(filtersKey(type), JSON.stringify(list));
    } catch {}
  }

  function askFilter(f?: CustomFilter) {
    draftId = f?.id;
    draftName = f?.name ?? '';
    draft = f ? fromStored(f.conditions, profiles, tags) : conditionsOf(filter);
    naming = true;
  }

  async function keepFilter() {
    persist(saveFilter(saved, draftName, toStored(draft, profiles, tags, saved.find((f) => f.id === draftId)?.conditions), draftId));
    toast('Filter saved');
  }

  function dropFilter(f: CustomFilter) {
    persist(removeFilter(saved, f.id));
    toast(`Filter ${f.name} deleted`);
  }

  let barHeight = $state(0);
  let frame = $state<HTMLElement>();

  function measure() {
    const main = document.querySelector('main');
    if (!main) return;
    const cs = getComputedStyle(main);
    const lead = frame ? frame.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - parseFloat(cs.paddingTop) : 0;
    barHeight = main.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - lead;
  }

  $effect(() => {
    measure();
    const main = document.querySelector('main');
    if (!main) return;
    const watch = new ResizeObserver(measure);
    watch.observe(main);
    return () => watch.disconnect();
  });

  function jump(id: number | null) {
    if (id) document.getElementById(`item-${id}`)?.scrollIntoView({ block: 'start' });
  }

  function toggleSelecting() {
    selecting = !selecting;
    selected = [];
  }

  function toggle(id: number) {
    selected = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
  }

  function toggleAll() {
    const ids = shown.map((i) => i.id);
    selected = allShown ? selected.filter((x) => !ids.includes(x)) : [...new Set([...selected, ...ids])];
  }

  async function askEdit() {
    monitor = '';
    profile = 0;
    rootFolder = '';
    ({ moveFiles } = bulkEditDefaults());
    tagMode = '';
    tagIds = [];
    foldersError = '';
    editing = true;
    try {
      folders = await request<Folder[]>('GET', addUrls(type, instance.id).rootFolders);
    } catch (e) {
      foldersError = messageOf(e);
    }
  }

  function toggleTag(id: number) {
    tagIds = tagIds.includes(id) ? tagIds.filter((x) => x !== id) : [...tagIds, id];
  }

  async function apply() {
    const change: BulkChange = {
      monitored: monitor === '' ? undefined : monitor === 'yes',
      profile,
      rootFolder,
      moveFiles,
      tags: tagMode ? { mode: tagMode, ids: tagIds } : undefined,
    };
    if (!hasChange(change)) throw new Error('Choose at least one change');
    const call = bulkEditCall(type, instance.id, selected, change);
    await request(call.method, call.path, call.body);
    toast(`${count(selected.length)} changed`);
    await load();
  }

  function askDelete() {
    ({ exclusion } = bulkDeleteDefaults());
    deleting = true;
  }

  async function removeSelected() {
    const call = bulkDeleteCall(type, instance.id, selected, exclusion);
    await request(call.method, call.path, call.body);
    toast(`${count(selected.length)} removed`);
    selected = [];
    await load();
  }

  function readTile() {
    try {
      return localStorage.getItem(tileKey);
    } catch {
      return null;
    }
  }

  function stored(): View {
    try {
      return storedView(localStorage.getItem(viewKey));
    } catch {
      return 'table';
    }
  }

  function show(v: View) {
    view = v;
    held = null;
    try {
      localStorage.setItem(viewKey, v);
    } catch {}
  }

  let held = $state<number | null>(null);
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let swallow = false;
  let touch = false;

  function press(e: PointerEvent, id: number) {
    swallow = false;
    touch = e.pointerType !== 'mouse';
    clearTimeout(holdTimer);
    if (!touch) return;
    holdTimer = setTimeout(() => {
      held = id;
      swallow = true;
    }, holdMs);
  }

  const release = () => clearTimeout(holdTimer);

  function away(e: PointerEvent) {
    if (held !== null && !(e.target instanceof Element && e.target.closest('.turn.held'))) held = null;
  }

  function click(e: MouseEvent) {
    if (!swallow) return;
    swallow = false;
    e.preventDefault();
  }

  function tint(e: Event) {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    const book = img.closest<HTMLElement>('.book');
    if (!book) return;
    const { bg, fg } = spineOf(averageRgb(pixels(img, 8, 12)));
    book.style.setProperty('--spine', bg);
    book.style.setProperty('--ink', fg);
  }

  async function load() {
    const urls = libraryUrls(type, instance.id);
    const fetch = async () => {
      const [raw, p, t] = await Promise.all([request<never[]>('GET', urls.items), request<Named[]>('GET', urls.profiles), request<Tag[]>('GET', urls.tags)]);
      return { items: libraryItems(type, raw), profiles: p, tags: t };
    };
    try {
      await keptThenFresh(kept, instance.id, fetch, (d) => {
        items = d.items;
        selected = selected.filter((id) => d.items.some((i) => i.id === id));
        profiles = d.profiles;
        tags = d.tags;
      });
      const names = migrateFilters(saved, profiles, tags);
      if (JSON.stringify(names) !== JSON.stringify(saved)) persist(names);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  $effect(() => {
    untrack(load);
  });
</script>

{#snippet conditionFields(c: Conditions)}
  <select class="input" aria-label="Monitored" bind:value={c.monitored}>
    <option value="all">Monitored: all</option>
    <option value="yes">Monitored</option>
    <option value="no">Not monitored</option>
  </select>
  <select class="input" aria-label="Status" bind:value={c.status}>
    <option value="">Status: all</option>
    {#each statuses(items ?? []) as s (s)}<option value={s}>{s}</option>{/each}
  </select>
  <select class="input" aria-label="Quality profile" bind:value={c.profile}>
    <option value={0}>Profile: all</option>
    {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
  </select>
  <select class="input" aria-label="Tag" bind:value={c.tag}>
    <option value={0}>Tag: all</option>
    {#each tags as t (t.id)}<option value={t.id}>{t.label}</option>{/each}
  </select>
  <label class="check"><input type="checkbox" bind:checked={c.missing} />Missing only</label>
{/snippet}

<svelte:window onpointerdown={away} />

<div class="lib">
<Toolbar
  label="Library"
  {segments}
  actions={[
    { label: 'Update all', icon: 'refresh', disabled: busy, onclick: () => run(updateAllCall(type, instance.id), 'Update all', 'Refresh started') },
    { label: 'RSS Sync', icon: 'rss', disabled: busy, onclick: () => run(rssSyncCall(instance.id), 'RSS sync', 'RSS sync started') },
    { label: 'Search all', icon: 'search', onclick: () => (searchingAll = true) },
    { label: 'Select mode', icon: 'select', pressed: selecting, onclick: toggleSelecting },
  ]}
>
  {#if sized && !narrow.on}<input class="sizer" type="range" min={tileRange.min} max={tileRange.max} aria-label="Size" title="Size" bind:value={tile} />{/if}
  {#if !narrow.on}<input class="input search" type="search" placeholder="Search the title" aria-label="Search the title" bind:value={filter.query} />{/if}
  <Menu label="View" icon="view" iconly>
    {#each views as v (v.key)}
      <button class="btn" class:primary={view === v.key} aria-pressed={view === v.key} onclick={() => show(v.key)}>{v.label}</button>
    {/each}
    {#if sized}<input class="insizer" type="range" min={tileRange.min} max={tileRange.max} aria-label="Size in the menu" bind:value={tile} />{/if}
  </Menu>
  <Menu label="Sort" icon="sort" iconly>
    {#each sortOptions as o (o.key)}
      <button class="btn" class:primary={sortKey === o.key} aria-pressed={sortKey === o.key} onclick={() => (sortKey = o.key)}>{o.label}</button>
    {/each}
    <button class="btn" aria-label={direction === 'asc' ? 'Ascending' : 'Descending'} onclick={() => (direction = direction === 'asc' ? 'desc' : 'asc')}>
      <Icon name="chevron" size={16} />{direction === 'asc' ? 'Ascending' : 'Descending'}
    </button>
  </Menu>
  <Menu label="Filter" icon="filter" iconly>
    {#if items}
      <input class="input infilter" type="search" placeholder="Search the title" aria-label="Search the title in the filter" bind:value={filter.query} />
      {@render conditionFields(filter)}
      <div class="saved" role="group" aria-label="Saved filters">
        {#each saved as f (f.id)}
          {@const ids = fromStored(f.conditions, profiles, tags)}
          <div class="savedrow">
            <button class="btn" class:primary={sameConditions(conditionsOf(filter), ids)} aria-pressed={sameConditions(conditionsOf(filter), ids)} onclick={() => (filter = applyConditions(filter, ids))}>{f.name}</button>
            <button class="btn tool" title="Edit {f.name}" aria-label="Edit {f.name}" onclick={() => askFilter(f)}><Icon name="edit" size={16} /></button>
            <button class="btn tool" title="Delete {f.name}" aria-label="Delete {f.name}" onclick={() => dropFilter(f)}><Icon name="trash" size={16} /></button>
          </div>
        {/each}
        <button class="btn" onclick={() => askFilter()}><Icon name="plus" size={16} />Save as custom filter…</button>
      </div>
    {:else}
      <span class="dim">Loading…</span>
    {/if}
  </Menu>
</Toolbar>

<div class="frame" bind:this={frame}>
{#if jumps.length}
  <nav class="jumpcol" aria-label="Jump to letter" style:height="{barHeight}px">
    {#each jumps as j (j.letter)}
      <button disabled={j.id === null} onclick={() => jump(j.id)}>{j.letter}</button>
    {/each}
  </nav>
{/if}
<div class="page" style:--tile="{tile}px">
  {#if error}
    <Notice>The library could not be loaded: {error}</Notice>
  {/if}

  {#if items === null && !error}
    <Skeleton rows={4} label="Loading the library…" />
  {/if}

  {#if items}
    {#if narrow.on}
      <input class="input search" type="search" placeholder="Search the title" aria-label="Search the title" bind:value={filter.query} />
    {/if}
    {#if selecting}
      <div class="bulk" role="group" aria-label="Selection">
        <label class="check"><input type="checkbox" aria-label="Select all shown" checked={allShown} disabled={shown.length === 0} onchange={toggleAll} /><strong>{selected.length} selected</strong></label>
        <button class="btn small" disabled={!selected.length} onclick={askEdit}><Icon name="edit" size={16} />Edit…</button>
        <button class="btn small danger" disabled={!selected.length} onclick={askDelete}><Icon name="trash" size={16} />Delete…</button>
        <button class="btn small" disabled={!selected.length} onclick={() => (selected = [])}>Clear</button>
      </div>
    {/if}

    {#if items.length === 0}
      <p class="dim">This instance has no {noun} yet</p>
    {:else if shown.length === 0}
      <p class="dim">No {noun} match these filters</p>
    {:else if view === 'grid'}
      <div class="grid" use:zoom={sizer}>
        {#each shown as i (i.id)}
          {@const st = statusBar(type, i)}
          <div class="card" id="item-{i.id}">
            <div class="cover">
              <a href={href(i)} tabindex="-1" aria-hidden="true"><Poster src={hires ? shelfPosterUrl({ instance: instance.id, seriesId: i.id }) : cover(i)} title={i.title} lift /></a>
              {#if selecting}<label class="pick"><span class="disc"><input type="checkbox" aria-label="Select {i.title}" checked={selected.includes(i.id)} onchange={() => toggle(i.id)} /></span></label>{/if}
            </div>
            <StatusBar kind={st.kind} pct={st.pct} label="{i.title}: {type === 'sonarr' ? `${i.files} of ${i.episodes} episodes` : st.kind === 'running' ? 'Not released' : i.info}{i.monitored ? '' : ', not monitored'}" />
            <a class="title" href={href(i)}>{i.title}</a>
            <span class="dim small">{i.year || ''}{i.monitored ? '' : ' · not monitored'}</span>
          </div>
        {/each}
      </div>
    {:else if view === 'overview'}
      <div class="rows">
        {#each shown as i (i.id)}
          {@const st = statusBar(type, i)}
          <article class="row scrim" id="item-{i.id}">
            <div class="cover">
              <a href={href(i)} tabindex="-1" aria-hidden="true"><Poster src={cover(i)} title={i.title} /></a>
              {#if selecting}<label class="pick"><span class="disc"><input type="checkbox" aria-label="Select {i.title}" checked={selected.includes(i.id)} onchange={() => toggle(i.id)} /></span></label>{/if}
            </div>
            <div class="body">
              <div class="head"><a class="title" href={href(i)}>{i.title}</a>{#if !i.monitored}<span class="badge">not monitored</span>{/if}</div>
              {#if i.overview}<p class="plot">{i.overview}</p>{/if}
              <p class="facts dim small">{factsOf(type, i, profileName.get(i.profileId)).join(' · ')}</p>
              <div class="prog"><StatusBar kind={st.kind} pct={st.pct} label="{i.title}: {progressOf(type, i)}" /><span class="small" class:warn={i.missing}>{progressOf(type, i)}</span></div>
            </div>
          </article>
        {/each}
      </div>
    {:else if view === 'fanart'}
      <div class="grid fan" use:zoom={sizer}>
        {#each shown as i (i.id)}
          {@const st = statusBar(type, i)}
          <div class="card fcard" id="item-{i.id}">
            <a href={href(i)} tabindex="-1" aria-hidden="true"><Poster src={fanartUrl(instance.id, i.id)} title={i.title} ratio="16 / 9" lift /></a>
            {#if selecting}<label class="pick"><span class="disc"><input type="checkbox" aria-label="Select {i.title}" checked={selected.includes(i.id)} onchange={() => toggle(i.id)} /></span></label>{/if}
            <div class="cap">
              <a class="title" href={href(i)}>{#if i.logo && !logoBad.includes(`${instance.id}/${i.id}`)}<img class="logo" src={logoUrl(instance.id, i.id)} alt="" loading="lazy" onerror={() => (logoBad = [...logoBad, `${instance.id}/${i.id}`])} /><span class="sr">{i.title}</span>{:else}{i.title}{/if}</a>
              <StatusBar kind={st.kind} pct={st.pct} label="{i.title}: {progressOf(type, i)}{i.monitored ? '' : ', not monitored'}" />
            </div>
          </div>
        {/each}
      </div>
    {:else if view === 'banner'}
      <div class="brows">
        {#each shown as i (i.id)}
          {@const st = statusBar(type, i)}
          <article class="bcard scrim" id="item-{i.id}">
            <div class="cover">
              <a href={href(i)} tabindex="-1" aria-hidden="true"><Poster src={i.banner ? bannerUrl(instance.id, i.id) : fanartUrl(instance.id, i.id)} title={i.title} ratio="758 / 140" /></a>
              {#if !i.banner && i.logo && !logoBad.includes(`${instance.id}/${i.id}`)}<img class="blogo" src={logoUrl(instance.id, i.id)} alt="" loading="lazy" onerror={() => (logoBad = [...logoBad, `${instance.id}/${i.id}`])} />{/if}
              {#if selecting}<label class="pick"><span class="disc"><input type="checkbox" aria-label="Select {i.title}" checked={selected.includes(i.id)} onchange={() => toggle(i.id)} /></span></label>{/if}
            </div>
            <div class="binfo">
              <a class="title" href={href(i)}>{i.title}</a>
              <span class="small">{factsOf(type, i).join(' · ')}</span>
              <span class="small">{progressOf(type, i)}{nextOf(i) ? ` · ${nextOf(i)}` : ''}</span>
              <StatusBar kind={st.kind} pct={st.pct} label="{i.title}: {progressOf(type, i)}{i.monitored ? '' : ', not monitored'}" />
            </div>
          </article>
        {/each}
      </div>
    {:else if view === 'glass'}
      <div class="grid gl" use:zoom={sizer}>
        {#each shown as i (i.id)}
          {@const st = statusBar(type, i)}
          <article class="gcard scrim" id="item-{i.id}">
            <img class="gsrc" src={blurUrl(instance.id, i.id)} alt="" loading="lazy" onload={paint} /><canvas class="gbg" aria-hidden="true"></canvas>
            <div class="cover">
              <a href={href(i)} tabindex="-1" aria-hidden="true"><Poster src={cover(i)} title={i.title} lift /></a>
              {#if selecting}<label class="pick"><span class="disc"><input type="checkbox" aria-label="Select {i.title}" checked={selected.includes(i.id)} onchange={() => toggle(i.id)} /></span></label>{/if}
            </div>
            <div class="gbody">
              <a class="title" href={href(i)}>{i.title}</a>
              <span class="small">{i.year || ''}{i.monitored ? '' : ' · not monitored'}</span>
              <span class="small" class:warn={i.missing}>{progressOf(type, i)}</span>
              <StatusBar kind={st.kind} pct={st.pct} label="{i.title}: {progressOf(type, i)}{i.monitored ? '' : ', not monitored'}" />
            </div>
          </article>
        {/each}
      </div>
    {:else if view === 'flip'}
      <div class="grid" use:zoom={sizer}>
        {#each shown as i (i.id)}
          {@const st = statusBar(type, i)}
          <div class="turn" class:held={held === i.id} id="item-{i.id}" role="presentation" onpointerdown={(e) => press(e, i.id)} onpointerup={release} onpointercancel={release} onpointerleave={release} oncontextmenu={(e) => touch && e.preventDefault()} onclick={click}>
            <div class="inner">
              <div class="face front"><Poster src={hires ? shelfPosterUrl({ instance: instance.id, seriesId: i.id }) : cover(i)} title={i.title} /></div>
              <div class="face back scrim">
                <strong class="bname">{i.title}</strong>
                <span class="small">{factsOf(type, i, profileName.get(i.profileId)).join(' · ')}</span>
                {#if i.overview}<p class="plot">{i.overview}</p>{/if}
                <span class="small" class:warn={i.missing}>{progressOf(type, i)}</span>
              </div>
            </div>
            {#if selecting}<label class="pick"><span class="disc"><input type="checkbox" aria-label="Select {i.title}" checked={selected.includes(i.id)} onchange={() => toggle(i.id)} /></span></label>{/if}
            <StatusBar kind={st.kind} pct={st.pct} label="{i.title}: {progressOf(type, i)}{i.monitored ? '' : ', not monitored'}" />
            <a class="title" href={href(i)}>{i.title}</a>
          </div>
        {/each}
      </div>
    {:else if view === 'shelf'}
      <div class="shelf" use:zoom={sizer} onloadcapture={tint}>
        {#each shown as i (i.id)}
          <div class="book" id="item-{i.id}">
            <a class="spine" href={href(i)}><span class="stitle">{i.title}</span></a>
            <a class="open" href={href(i)} tabindex="-1" aria-hidden="true"><Poster src={cover(i)} title={i.title} /></a>
            {#if selecting}<label class="pick"><span class="disc"><input type="checkbox" aria-label="Select {i.title}" checked={selected.includes(i.id)} onchange={() => toggle(i.id)} /></span></label>{/if}
          </div>
        {/each}
      </div>
    {:else}
      <div class="tablewrap">
        <table class="list">
          <thead>
            <tr>{#if selecting}<th class="sel"></th>{/if}<th></th><th>Title</th><th class="nw">Year</th><th class="nw">Status</th><th class="nw">{type === 'sonarr' ? 'Episodes' : 'File'}</th><th class="opt">Profile</th><th class="opt">Tags</th><th class="nw opt">Size</th><th class="nw late">Added</th></tr>
          </thead>
          <tbody>
            {#each shown as i (i.id)}
              <tr id="item-{i.id}">
                {#if selecting}<td class="sel"><label class="hit"><input type="checkbox" aria-label="Select {i.title}" checked={selected.includes(i.id)} onchange={() => toggle(i.id)} /></label></td>{/if}
                <td class="thumb"><Poster src={cover(i)} title={i.title} width="36px" /></td>
                <td data-label="Title"><a href={href(i)}>{i.title}</a>{#if !i.monitored} <span class="badge">not monitored</span>{/if}</td>
                <td class="nw" data-label="Year">{i.year || ''}</td>
                <td class="nw" data-label="Status">{i.status}</td>
                <td class="nw" data-label={type === 'sonarr' ? 'Episodes' : 'File'}><span class:warn={i.missing}>{i.info}</span></td>
                <td class="opt" data-label="Profile">{profileName.get(i.profileId) ?? ''}</td>
                <td class="opt" data-label="Tags">{i.tagIds.map((t) => tagName.get(t) ?? t).join(', ')}</td>
                <td class="nw opt" data-label="Size">{i.size ? size(i.size) : ''}</td>
                <td class="nw late" data-label="Added">{addedDate(i.added)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
    <footer class="foot float"><span>{shown.length} of {items.length} {noun}</span><span class="dim">{statsText(type, libraryStats(shown))}</span></footer>
  {/if}
</div>
</div>
</div>

<ConfirmDialog bind:open={naming} title={draftId ? 'Edit filter' : 'Save custom filter'} label="Save" onconfirm={keepFilter}>
  <label class="field">
    <span>Name</span>
    <input class="input" bind:value={draftName} />
  </label>
  {@render conditionFields(draft)}
</ConfirmDialog>

<ConfirmDialog bind:open={searchingAll} title="Search all missing {noun}?" label="Search" onconfirm={searchAllMissing}>
  <p>{instance.name || instance.id} will search for every monitored {type === 'sonarr' ? 'episode' : 'movie'} that is missing. This can send many requests to your indexers.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={editing} title="Edit {count(selected.length)}" label="Apply to {count(selected.length)}" onconfirm={apply}>
  <label class="field">
    <span>Monitored</span>
    <select class="input" bind:value={monitor}>
      <option value="">No change</option>
      <option value="yes">Monitored</option>
      <option value="no">Not monitored</option>
    </select>
  </label>
  <label class="field">
    <span>Quality profile</span>
    <select class="input" bind:value={profile}>
      <option value={0}>No change</option>
      {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
    </select>
  </label>
  <label class="field">
    <span>Root folder</span>
    <select class="input" bind:value={rootFolder}>
      <option value="">No change</option>
      {#each folders as f (f.id)}<option value={f.path}>{f.path}</option>{/each}
    </select>
  </label>
  {#if foldersError}<Notice>The root folders could not be loaded: {foldersError}</Notice>{/if}
  {#if rootFolder}
    <label class="check"><input type="checkbox" bind:checked={moveFiles} />Move the files to the new root folder</label>
  {/if}
  <label class="field">
    <span>Tags</span>
    <select class="input" bind:value={tagMode}>
      <option value="">No change</option>
      <option value="add">Add the chosen tags</option>
      <option value="remove">Remove the chosen tags</option>
      <option value="replace">Replace all tags with the chosen tags</option>
    </select>
  </label>
  {#if tagMode}
    <div class="field" role="group" aria-label="Tags">
      {#each tags as t (t.id)}
        <label class="check"><input type="checkbox" checked={tagIds.includes(t.id)} onchange={() => toggleTag(t.id)} />{t.label}</label>
      {:else}
          <span class="dim">There are no tags yet</span>
        {/each}
      </div>
  {/if}
</ConfirmDialog>

<ConfirmDialog bind:open={deleting} title="Delete {count(selected.length)}?" label="Delete {count(selected.length)}" danger onconfirm={removeSelected}>
  <p>{count(selected.length)} will be removed from {instance.name || instance.id}. Their files stay on the disk.</p>
  <label class="check"><input type="checkbox" bind:checked={exclusion} />Add import list exclusion</label>
</ConfirmDialog>

<style>
  .lib {
    display: flex;
    flex-direction: column;
    min-height: 100%;
  }

  .frame {
    display: flex;
    flex: 1;
    gap: var(--s3);
  }

  .page {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }

  .tablewrap {
    container: lib / inline-size;
    overflow-x: auto;
  }

  @media (min-width: 769px) {
    @container lib (max-width: 640px) {
      .opt {
        display: none;
      }
    }

    @container lib (max-width: 520px) {
      .late {
        display: none;
      }
    }
  }

  .foot {
    position: sticky;
    bottom: calc(var(--float-gap) - var(--s4));
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--s1) var(--s3);
    margin: auto 0 calc(var(--s4) * -1);
    padding: var(--s2) var(--s4);
    font-size: var(--fs-m);
  }

  .search {
    width: clamp(110px, 14vw, 200px);
    min-height: calc(var(--tap) - 4px);
  }

  .infilter,
  .insizer {
    display: none;
  }

  .sizer {
    width: 96px;
    accent-color: var(--acc);
  }

  @container bar (max-width: 800px) {
    .search {
      display: none;
    }

    .sizer {
      display: none;
    }

    .infilter,
    .insizer {
      display: block;
    }
  }

  .tablewrap :global(.list th),
  .tablewrap :global(.list td) {
    padding-right: var(--s2);
    padding-left: var(--s2);
  }

  .nw {
    white-space: nowrap;
  }

  .jumpcol {
    align-self: flex-start;
    position: sticky;
    top: var(--s4);
    order: 2;
    flex: none;
    animation: unhide 0s var(--dur) backwards;
    display: flex;
    flex-direction: column;
    width: 28px;
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
  }

  @keyframes unhide {
    from {
      visibility: hidden;
    }
  }

  .jumpcol button {
    flex: 1;
    min-height: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--acc);
    font: inherit;
    font-size: var(--fs-s);
    line-height: 1;
    cursor: pointer;
  }

  .jumpcol button:disabled {
    color: var(--dim);
    cursor: default;
  }

  .jumpcol button:enabled:hover {
    background: var(--hover);
  }

  .saved,
  .savedrow {
    display: flex;
    gap: var(--s2);
  }

  .saved {
    flex-direction: column;
    padding-top: var(--s2);
    border-top: 1px solid var(--line2);
  }

  .savedrow .btn:first-child {
    flex: 1;
    min-width: 0;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, min(var(--tile), 100%));
    justify-content: space-between;
    touch-action: pan-x pan-y;
    gap: var(--s4) var(--s3);
  }

  .title::after {
    position: absolute;
    inset: 0;
    content: '';
  }

  .fcard .title::after {
    display: none;
  }

  .fcard .cap {
    pointer-events: none;
  }

  .fcard .title {
    pointer-events: auto;
  }

  .card {
    position: relative;
    content-visibility: auto;
    contain-intrinsic-size: auto calc(var(--tile) * 1.5 + 56px);
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    min-width: 0;
    color: var(--txt);
  }

  .fan {
    grid-template-columns: repeat(auto-fill, min(calc(var(--tile) * 2), 100%));
  }

  .fcard {
    position: relative;
    contain-intrinsic-size: auto calc(var(--tile) * 1.125);
  }

  .fcard .cap {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    padding: var(--s4) var(--s2) var(--s2);
    border-radius: 0 0 var(--radius) var(--radius);
    background: linear-gradient(to bottom, transparent, var(--glass-bar));
  }

  .fcard .pick {
    top: var(--s1);
    left: var(--s1);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .logo {
    display: block;
    max-width: 100%;
    height: calc(var(--tile) * 0.36);
    object-fit: contain;
    object-position: left center;
  }

  .brows {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }

  .bcard {
    position: relative;
    content-visibility: auto;
    contain-intrinsic-size: auto calc(var(--tile) * 1.4);
    width: 100%;
    max-width: calc(var(--tile) * 6);
    overflow: hidden;
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    box-shadow: var(--lg-edge);
  }

  .bcard .cover :global(.poster) {
    border: 0;
    border-radius: 0;
  }

  .blogo {
    position: absolute;
    top: 50%;
    left: 50%;
    max-width: 70%;
    max-height: 70%;
    transform: translate(-50%, -50%);
    pointer-events: none;
  }

  .binfo {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    padding: var(--s2) var(--s3) var(--s3);
  }

  .gl {
    grid-template-columns: repeat(auto-fill, min(calc(var(--tile) * 2.4), 100%));
  }

  .gcard {
    position: relative;
    content-visibility: auto;
    contain-intrinsic-size: auto calc(var(--tile) * 1.5 + 24px);
    display: grid;
    grid-template-columns: calc(var(--tile) * 0.9) minmax(0, 1fr);
    gap: var(--s3);
    padding: var(--s3);
    overflow: hidden;
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    box-shadow: var(--lg-edge);
  }

  .gcard::after {
    position: absolute;
    inset: 0;
    z-index: -2;
    border-radius: inherit;
    background: linear-gradient(var(--ambient-shade), var(--ambient-shade)), var(--glass);
    content: '';
    pointer-events: none;
  }

  .gsrc {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }

  .gbg {
    position: absolute;
    inset: 0;
    z-index: -3;
    width: 100%;
    height: 100%;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--dur) var(--ease);
  }

  .gbg:global(.ready) {
    opacity: 1;
  }

  .gbody {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    min-width: 0;
  }

  .gbody :global(.track) {
    margin-top: auto;
  }

  .turn {
    position: relative;
    content-visibility: auto;
    contain-intrinsic-size: auto calc(var(--tile) * 1.5 + 32px);
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    min-width: 0;
    color: var(--txt);
    perspective: calc(var(--tile) * 5);
    user-select: none;
    -webkit-touch-callout: none;
  }

  .turn .title::after {
    z-index: 0;
  }

  .turn .inner {
    position: relative;
    aspect-ratio: 2 / 3;
    transform-style: preserve-3d;
    transition: transform var(--dur) var(--ease);
  }

  .turn .face {
    position: absolute;
    inset: 0;
    backface-visibility: hidden;
  }

  .back {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    padding: var(--s2);
    overflow: hidden;
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    box-shadow: var(--lg-edge);
    font-size: var(--fs-s);
    background: var(--glass);
    transform: rotateY(180deg);
  }

  .bname {
    font-size: var(--fs-m);
  }

  .back .plot {
    -webkit-line-clamp: 5;
    line-clamp: 5;
    flex: 1 1 0;
    min-height: 0;
  }

  .turn.held .inner,
  .turn:focus-within .inner {
    transform: rotateY(180deg);
  }

  @media (hover: hover) {
    .turn:hover .inner {
      transform: rotateY(180deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .turn.held .inner,
    .turn:focus-within .inner,
    .turn:hover .inner {
      transform: none;
    }

    .turn .back {
      opacity: 0;
      transform: none;
    }

    .turn.held .back,
    .turn:focus-within .back,
    .turn:hover .back {
      opacity: 1;
    }

    .turn.held .front,
    .turn:focus-within .front,
    .turn:hover .front {
      opacity: 0;
    }
  }

  .shelf {
    --r: 0.3;
    --t: max(var(--tile), 110px);
    display: flex;
    flex-wrap: wrap;
    gap: var(--s4) 0;
    padding-inline: calc(var(--t) * 0.35);
    overflow-x: clip;
    touch-action: pan-x pan-y;
  }

  .book {
    position: relative;
    content-visibility: auto;
    contain-intrinsic-size: auto var(--t) calc(var(--t) * 1.5);
    flex: none;
    width: var(--t);
    height: calc(var(--t) * 1.5);
    margin-inline: calc(var(--t) * -0.35 + 2px);
    pointer-events: none;
  }

  .book:hover,
  .book:focus-within {
    z-index: 3;
  }

  .spine {
    display: flex;
    justify-content: center;
    width: calc(var(--t) * var(--r));
    height: 100%;
    margin-inline: auto;
    overflow: hidden;
    border-radius: 3px;
    background: var(--spine, var(--poster-b));
    box-shadow: var(--lg-edge);
    color: var(--ink, var(--txt));
    font-size: var(--fs-m);
    line-height: 1.3;
    pointer-events: auto;
  }

  .stitle {
    display: block;
    height: 100%;
    padding: var(--s2) 0;
    writing-mode: vertical-rl;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .book .open {
    position: absolute;
    inset: 0;
    display: block;
    opacity: 0;
    pointer-events: none;
    transform: scaleX(var(--r));
    transition:
      transform var(--dur) var(--ease),
      opacity var(--dur) var(--ease);
  }

  .book:hover .open,
  .book:focus-within .open {
    opacity: 1;
    pointer-events: auto;
    transform: scaleX(1);
  }

  .book:hover .spine,
  .book:focus-within .spine {
    opacity: 0;
  }

  .book .pick {
    left: calc(50% - 17px);
    width: 34px;
    pointer-events: auto;
  }

  .rows {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }

  .row {
    position: relative;
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: var(--s3);
    padding: var(--s3);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    box-shadow: var(--lg-edge);
    content-visibility: auto;
    contain-intrinsic-size: auto 150px;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    min-width: 0;
  }

  .head {
    display: flex;
    align-items: baseline;
    gap: var(--s2);
    min-width: 0;
    font-size: var(--fs-l);
  }

  .plot,
  .facts {
    margin: 0;
  }

  .plot {
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  .prog {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    max-width: 280px;
    margin-top: auto;
  }

  .title {
    display: block;
    white-space: nowrap;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .pick input,
  .sel input {
    flex: none;
    width: 22px;
    height: 22px;
    accent-color: var(--acc);
  }

  .cover {
    position: relative;
  }

  .pick {
    z-index: 1;
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
  }

  .disc {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border: 1px solid var(--line3);
    border-radius: 50%;
    background: color-mix(in srgb, var(--panel) 85%, transparent);
  }

  .hit {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: var(--tap);
    min-height: var(--tap);
  }

  .sel {
    width: 36px;
  }

  .bulk {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
  }

  .small {
    font-size: var(--fs-s);
  }

  .thumb {
    width: 52px;
  }

  .warn {
    color: var(--warn);
  }

  @media (max-width: 768px) {
    .search {
      width: 100%;
    }

    .row {
      grid-template-columns: 72px minmax(0, 1fr);
      gap: var(--s2);
      padding: var(--s2);
    }

    .plot {
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }

    .insizer {
      display: block;
    }

    .tablewrap tr {
      position: relative;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--s2) var(--s3);
      padding-left: 76px;
    }

    .tablewrap td {
      display: block;
      min-width: 0;
      padding: 0;
    }

    .tablewrap td[data-label]::before {
      display: block;
      flex: none;
      font-size: var(--fs-s);
    }

    .tablewrap td[data-label="Title"] {
      grid-column: 1 / -1;
      font-size: var(--fs-l);
    }

    .tablewrap td[data-label="Title"]::before {
      display: none;
    }

    .tablewrap td:empty {
      display: none;
    }

    .thumb {
      position: absolute;
      top: var(--s3);
      left: var(--s3);
      width: auto;
    }

    .sel {
      position: absolute;
      top: var(--s2);
      right: var(--s2);
      width: auto;
    }
  }
</style>
