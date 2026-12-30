<script module lang="ts">
  import type { LibItem, Named, Tag } from '../lib/library.ts';

  const kept = new Map<string, { items: LibItem[]; profiles: Named[]; tags: Tag[] }>();
</script>

<script lang="ts">
  import { picker } from '../lib/picker.ts';
  import { t } from '../lib/i18n.ts';
  import { tick, untrack } from 'svelte';
  import BulkRenameDialog from '../components/BulkRenameDialog.svelte';
  import BulkBar from '../components/BulkBar.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Dialog from '../components/Dialog.svelte';
  import Explain from '../components/Explain.svelte';
  import Icon from '../components/Icon.svelte';
  import ImportDialog from '../components/ImportDialog.svelte';
  import Menu from '../components/Menu.svelte';
  import MenuItem from '../components/MenuItem.svelte';
  import SortHead from '../components/SortHead.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import Notice from '../components/Notice.svelte';
  import ParseDialog from '../components/ParseDialog.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import StatusBar from '../components/StatusBar.svelte';
  import { posterUrl, type Call } from '../lib/activity.ts';
  import { addUrls, newItems, type Folder } from '../lib/add.ts';
  import { paint, pixels } from '../lib/lowres.ts';
  import { averageRgb, spineOf } from '../lib/spine.ts';
  import { keptThenFresh } from '../lib/kept.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { read, write } from '../lib/pick.ts';
  import { cellText, columnsKey, columnsOf, infoKey, infoLines, infoOptions, moveColumn, storedColumns, storedInfo, toggleColumn } from '../lib/columns.ts';
  import { live, watchQueue } from '../lib/queue.svelte.ts';
  import { applyConditions, conditionsOf, filtersKey, fromStored, migrateFilters, parseFilters, removeFilter, sameConditions, saveFilter, toStored, type Conditions, type CustomFilter, type StoredConditions } from '../lib/filters.ts';
  import { bulkDeleteCall, bulkDeleteDefaults, bulkEditCall, bulkMonitoringCall, bulkRefreshCall, bulkSearchCalls, refreshLabel, searchLabel, clampTile, blurUrl, bannerUrl, factsOf, fanartUrl, holdMs, logoUrl, nextOf, progressOf, storedTile, storedView, views, type View, tileRange, posterSize, posterSizes, type PosterSize, bulkEditDefaults, filterItems, hasChange, refreshCall, jumpTargets, legendOf, libraryOrder, orders, libraryDownloads, libraryItems, libraryStats, libraryUrls, noFilter, quickFilters, rssSyncCall, sortItems, sortOptions, sortStoreKey, statsColumns, statuses, storedSort, updateAllCall, type BulkChange, type Filter, type SortKey } from '../lib/library.ts';
  import { coverSet, monitorOptions } from '../lib/detail.ts';
  import { stateText } from '../lib/facts.ts';
  import { zoom } from '../lib/zoom.ts';
  import { detailHref } from '../lib/router.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { statusBar } from '../lib/status.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { searchAll, type ArrType } from '../lib/wanted.ts';
  import { rowStep } from '../lib/releases.ts';

  const viewKey = 'arrhub.library.view';
  const tileKey = 'arrhub.library.tile';
  import { apiBase } from '../lib/system.ts';
  import TagInput from '../components/TagInput.svelte';

  let { instance }: { instance: Instance } = $props();
  let type = $derived(instance.type as ArrType);
  let items = $state<LibItem[] | null>(null);
  let profiles = $state<Named[]>([]);
  let tags = $state<Tag[]>([]);
  let error = $state('');
  let filter = $state<Filter>({ ...noFilter });
  let sortKey = $state<SortKey>(sortStart().key);
  let direction = $state<'asc' | 'desc'>(sortStart().direction);
  let cols = $state(startColumns());
  let infos = $state(startInfo());
  let optioning = $state(false);
  let targets = $state<number[]>([]);
  let view = $state<View>(stored());
  let tile = $state(storedTile(readTile(), narrow.on ? 140 : 152));
  let settled = $state(untrack(() => clampTile(tile)));

  let saved = $state<CustomFilter[]>(readFilters());
  let naming = $state(false);
  let draftName = $state('');
  let draftId = $state<string | undefined>();
  let draftFrom = $state<CustomFilter>();
  let draft = $state<Conditions>(conditionsOf(noFilter));
  let selecting = $state(false);
  let filtering = $state(false);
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
  let seriesType = $state('');
  let seasonFolder = $state<'' | 'yes' | 'no'>('');
  let monitorNew = $state('');
  let minAvailability = $state('');
  let tagging = $state(false);
  let monitoring = $state(false);
  let monitorHow = $state('');
  let renaming = $state(false);
  let parsing = $state(false);
  let importOpen = $state(false);

  let profileName = $derived(new Map(profiles.map((p) => [p.id, p.name])));
  let tagName = $derived(new Map(tags.map((t) => [t.id, t.label])));
  let downloads = $derived(libraryDownloads(live.queue?.items ?? [], instance.id));
  let sortCtx = $derived({ profiles: profileName, tags: tagName });
  let cellCtx = $derived({ profiles: profileName, tags: tagName, downloads });
  let shown = $derived(sortItems(filterItems(items ?? [], filter), sortKey, direction, sortCtx));
  let limit = $state(rowStep);
  let visible = $derived(shown.slice(0, limit));
  let jumps = $derived(sortKey === 'title' ? jumpTargets(shown) : []);
  const overviewHas = ['year', 'network', 'studio', 'seasons', 'profile', 'size'];
  let shownColumns = $derived(columnsOf(type).filter((c) => cols.includes(c.key)).sort((a, b) => cols.indexOf(a.key) - cols.indexOf(b.key)));
  const sortField = (key: string) => (key === 'status' ? 'monitored' : key);
  let allShown = $derived(shown.length > 0 && shown.every((i) => selected.includes(i.id)));
  const isOn = (c: Partial<Conditions>) => sameConditions(conditionsOf(filter), { ...conditionsOf(noFilter), ...c });
  const count = (n: number) => t(`library.count.${type}`, { count: n });
  const noun = $derived(t(`library.noun.${type}`));
  const href = (i: LibItem) => detailHref(instance.id, i.id);
  const cover = (i: LibItem) => posterUrl({ instance: instance.id, seriesId: i.id, posterVersion: i.versions.poster });

  let logoBad = $state<string[]>([]);
  let sized = $derived(view === 'grid' || view === 'fanart' || view === 'banner' || view === 'glass' || view === 'flip' || view === 'shelf');
  const noQuick = { monitored: 'all', missing: false, status: '', profile: 0, tag: 0, extra: '' } as const;
  const sizer = { get: () => tile, set: (n: number) => (tile = n) };

  $effect(() => {
    const value = String(clampTile(tile));
    const timer = setTimeout(() => {
      settled = Number(value);
      try {
        localStorage.setItem(tileKey, value);
      } catch {}
    }, 300);
    return () => clearTimeout(timer);
  });

  let busy = $state(false);

  async function run(call: Call, label: string, done: string) {
    busy = true;
    try {
      await request(call.method, call.path, call.body);
      toast(done);
    } catch (e) {
      toast(t('detail.notStarted', { label, error: messageOf(e) }));
    } finally {
      busy = false;
    }
  }

  const refresh = (i: LibItem) => run(refreshCall(type, instance.id, i.id), t('library.refresh'), t('library.refreshOf', { title: i.title }));

  const updateTitles = () => (selected.length ? run(bulkRefreshCall(type, instance.id, selected), t('library.update'), t('library.refreshOf', { title: count(selected.length) })) : run(updateAllCall(type, instance.id), t('lib.updateAll'), t('library.refreshStarted')));

  async function searchTitles() {
    if (!selected.length) {
      searchingAll = true;
      return;
    }
    await searchFor(selected);
  }

  async function searchFor(ids: number[]) {
    busy = true;
    try {
      for (const call of bulkSearchCalls(type, instance.id, ids)) await request(call.method, call.path, call.body);
      toast(t('library.searchFor', { title: count(ids.length) }));
    } catch (e) {
      toast(t('library.searchFailed', { error: messageOf(e) }));
    } finally {
      busy = false;
    }
  }

  function askTags() {
    tagMode = 'add';
    tagIds = [];
    tagging = true;
  }

  async function applyTags() {
    const change: BulkChange = { tags: { mode: tagMode || 'add', ids: tagIds } };
    if (!hasChange(change)) throw new Error(t('library.chooseTag'));
    const call = bulkEditCall(type, instance.id, selected, change);
    await request(call.method, call.path, call.body);
    toast(t('library.tagsChanged', { title: count(selected.length) }));
    await load();
  }

  async function updateMonitoring() {
    if (!monitorHow) throw new Error(t('monitoring.choose'));
    const call = bulkMonitoringCall(instance.id, selected, monitorHow);
    await request(call.method, call.path, call.body);
    toast(t('library.monitoringChanged', { title: count(selected.length) }));
    await load();
  }

  const searchAllMissing = () => {
    const call = searchAll(type, instance.id, 'missing');
    return request(call.method, call.path, call.body).then(() => toast(t('library.missingSearchStarted')));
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
    draftFrom = f ?? saved.find((s) => sameConditions(conditionsOf(filter), fromStored(s.conditions, profiles, tags)));
    draftId = f?.id;
    draftName = f?.name ?? '';
    draft = f ? fromStored(f.conditions, profiles, tags) : conditionsOf(filter);
    naming = true;
  }

  async function keepFilter() {
    persist(saveFilter(saved, draftName, toStored(draft, profiles, tags, draftFrom?.conditions), draftId));
    toast(t('library.filterSaved'));
  }

  function dropFilter(f: CustomFilter) {
    persist(removeFilter(saved, f.id));
    toast(t('library.filterDeleted', { name: f.name }));
  }

  let barHeight = $state(0);
  let frame = $state<HTMLElement>();

  function measure() {
    const main = document.querySelector('main');
    if (!main || !frame) return;
    barHeight = innerHeight - frame.getBoundingClientRect().top - scrollY - parseFloat(getComputedStyle(main).paddingBottom);
  }

  $effect(() => {
    measure();
    const main = document.querySelector('main');
    if (!main) return;
    const watch = new ResizeObserver(measure);
    watch.observe(main);
    return () => watch.disconnect();
  });

  async function jump(id: number | null) {
    if (!id) return;
    limit = Math.max(limit, shown.findIndex((i) => i.id === id) + rowStep);
    await tick();
    document.getElementById(`item-${id}`)?.scrollIntoView({ block: 'start' });
  }

  function more(node: HTMLElement) {
    const watch = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) limit += rowStep;
    }, { rootMargin: '1500px' });
    watch.observe(node);
    return { destroy: () => watch.disconnect() };
  }

  $effect(() => {
    void [JSON.stringify(filter), sortKey, direction, view];
    limit = rowStep;
  });

  function toggleSelecting() {
    selecting = !selecting;
    selected = [];
  }

  const pick = picker<number>();

  function toggle(id: number, shift: boolean) {
    selected = pick(selected, shown.map((i) => i.id), id, shift);
  }

  function toggleAll() {
    const ids = shown.map((i) => i.id);
    selected = allShown ? selected.filter((x) => !ids.includes(x)) : [...new Set([...selected, ...ids])];
  }

  async function askEdit(ids: number[] = selected) {
    targets = ids;
    monitor = '';
    profile = 0;
    rootFolder = '';
    ({ moveFiles } = bulkEditDefaults());
    tagMode = '';
    tagIds = [];
    seriesType = '';
    seasonFolder = '';
    monitorNew = '';
    minAvailability = '';
    foldersError = '';
    editing = true;
    try {
      folders = await request<Folder[]>('GET', addUrls(type, instance.id).rootFolders);
    } catch (e) {
      foldersError = messageOf(e);
    }
  }

  async function apply() {
    const change: BulkChange = {
      monitored: monitor === '' ? undefined : monitor === 'yes',
      profile,
      rootFolder,
      moveFiles,
      tags: tagMode ? { mode: tagMode, ids: tagIds } : undefined,
      seriesType,
      seasonFolder: seasonFolder === '' ? undefined : seasonFolder === 'yes',
      monitorNew,
      minAvailability,
    };
    if (!hasChange(change)) throw new Error(t('library.chooseChange'));
    const call = bulkEditCall(type, instance.id, targets, change);
    await request(call.method, call.path, call.body);
    toast(t('library.changed', { title: count(targets.length) }));
    await load();
  }

  function askDelete() {
    ({ exclusion } = bulkDeleteDefaults());
    deleting = true;
  }

  async function removeSelected() {
    const call = bulkDeleteCall(type, instance.id, selected, exclusion);
    await request(call.method, call.path, call.body);
    toast(t('library.removed', { title: count(selected.length) }));
    selected = [];
    await load();
  }

  function sortStart() {
    return storedSort(type, read(sortStoreKey(type)));
  }

  function startColumns() {
    return storedColumns(type, read(columnsKey(type)));
  }

  function startInfo() {
    return storedInfo(type, read(infoKey(type)));
  }

  function sortBy(key: SortKey) {
    direction = key === sortKey && direction === 'asc' ? 'desc' : 'asc';
    sortKey = key;
    write(sortStoreKey(type), { key, direction });
  }

  function sortTo(key: SortKey) {
    sortKey = key;
    write(sortStoreKey(type), { key, direction });
  }

  function flip() {
    direction = direction === 'asc' ? 'desc' : 'asc';
    write(sortStoreKey(type), { key: sortKey, direction });
  }

  function setColumns(next: string[]) {
    cols = next;
    write(columnsKey(type), next);
  }

  const showInfo = (key: string) => setInfos(infos.includes(key) ? infos.filter((k) => k !== key) : [...infos, key]);

  function setInfos(next: string[]) {
    infos = next;
    write(infoKey(type), next);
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
      return 'grid';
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
        orders.set(instance.id, libraryOrder(d.items));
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

  $effect(() => watchQueue());
</script>

{#snippet conditionFields(c: Conditions, from?: StoredConditions)}
  <select class="input" aria-label={t('wanted.monitored')} bind:value={c.monitored}>
    <option value="all">{t('library.monitoredAll')}</option>
    <option value="yes">{t('wanted.monitored')}</option>
    <option value="no">{t('episode.notMonitored')}</option>
  </select>
  <select class="input" aria-label={t('lib.col.status')} bind:value={c.status}>
    <option value="">{t('library.statusAll')}</option>
    {#each statuses(items ?? []) as s (s)}<option value={s}>{stateText(s)}</option>{/each}
  </select>
  <select class="input" aria-label={t('lib.col.profile')} bind:value={c.profile}>
    <option value={0}>{t('library.profileAll')}</option>
    {#if c.profile === -1}<option value={-1}>{from?.profile ?? t('lib.unknown')}</option>{/if}
    {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
  </select>
  <select class="input" aria-label={t('library.tag')} bind:value={c.tag}>
    <option value={0}>{t('library.tagAll')}</option>
    {#if c.tag === -1}<option value={-1}>{from?.tag ?? t('lib.unknown')}</option>{/if}
    {#each tags as tag (tag.id)}<option value={tag.id}>{tag.label}</option>{/each}
  </select>
  <label class="check"><input type="checkbox" bind:checked={c.missing} />{t('library.missingOnly')}</label>
  {#if type === 'radarr'}
    <select class="input" aria-label={t('common.more')} bind:value={c.extra}>
      <option value="">{t('library.moreNone')}</option>
      <option value="wanted">{t('lib.quick.wanted')}</option>
      <option value="cutoff">{t('lib.quick.cutoff')}</option>
      <option value="downloaded">{t('calendar.status.downloaded')}</option>
    </select>
  {/if}
{/snippet}

{#snippet tools(i: LibItem, size = 16)}
  <button class="btn tool small ghost" title={t('library.refreshItem', { title: i.title })} aria-label={t('library.refreshItem', { title: i.title })} disabled={busy} onclick={() => refresh(i)}><Icon name="refresh" {size} /></button>
  {#if infos.includes('search')}<button class="btn tool small ghost" title={t(`library.searchItem.${type}`)} aria-label="{t(`library.searchItem.${type}`)}: {i.title}" disabled={busy} onclick={() => searchFor([i.id])}><Icon name="search" {size} /></button>{/if}
  <button class="btn tool small ghost" title={t('collection.editOf', { title: i.title })} aria-label={t('collection.editOf', { title: i.title })} onclick={() => askEdit([i.id])}><Icon name="edit" {size} /></button>
{/snippet}

<svelte:window onpointerdown={away} onresize={measure} />

<div class="lib" class:selecting>
<Toolbar
  label={t('menu.library')}
  actions={[
    { label: refreshLabel(selected.length), icon: 'refresh', disabled: busy, onclick: updateTitles },
    { label: t('library.rss'), icon: 'rss', disabled: busy, onclick: () => run(rssSyncCall(instance.id), t('library.rss'), t('library.rssStarted')) },
    ...(type === 'radarr' || selected.length ? [{ label: searchLabel(selected.length), icon: 'search' as const, part: 1, disabled: busy, onclick: searchTitles }] : []),
    ...(type === 'radarr' ? [{ label: t('wanted.manualImport'), icon: 'user' as const, part: 1, onclick: () => (importOpen = true) }] : []),
    { label: selecting ? t(type === 'sonarr' ? 'library.stopSelecting' : 'library.stopEditing') : t(`library.selectMode.${type}`), icon: selecting ? 'stop' : type === 'sonarr' ? 'check' : 'edit', part: 2, onclick: toggleSelecting },
    ...(selecting ? [{ label: t(allShown ? 'library.unselectAll' : 'library.selectAll'), icon: allShown ? ('selectAll' as const) : ('square' as const), part: 2, disabled: shown.length === 0, onclick: toggleAll }] : []),
    ...(type === 'sonarr' ? [{ label: t('parse.title'), icon: 'calculator' as const, part: 3, onclick: () => (parsing = true) }] : []),
    { label: t('wanted.options'), icon: type === 'sonarr' ? 'cells' : 'options', end: true, onclick: () => (optioning = true) },
  ]}
>
  <Menu label={t('library.view')} icon="view" iconly>
    {#each views as v (v.key)}
      <MenuItem label={v.label} on={view === v.key} onclick={() => show(v.key)} />
    {/each}
    {#if sized}<input class="insizer" type="range" min={tileRange.min} max={tileRange.max} aria-label={t('library.tileSize')} bind:value={tile} />{/if}
  </Menu>
  <Menu label={t('library.sort')} icon="sort" iconly>
    {#each sortOptions(type) as o (o.key)}
      <MenuItem label={o.label} on={sortKey === o.key} order={direction} onclick={() => (sortKey === o.key ? flip() : sortTo(o.key))} />
    {/each}
  </Menu>
  <Menu label={t('wanted.filter')} icon="filter" iconly active={filter.query !== '' || !isOn(noFilter)}>
    {#each quickFilters(type) as q (q.key)}
      <MenuItem label={q.label} on={isOn(q.conditions)} onclick={() => (filter = { ...filter, ...noQuick, ...q.conditions })} />
    {/each}
    {#if saved.length}<hr />{/if}
    {#each saved as f (f.id)}
      {@const ids = fromStored(f.conditions, profiles, tags)}
      <MenuItem label={f.name} on={isOn(ids)} onclick={() => (filter = applyConditions(filter, ids))} />
    {/each}
    <hr />
    <MenuItem label={t('library.customFilters')} onclick={() => (filtering = true)} />
  </Menu>
</Toolbar>

<div class="frame" bind:this={frame}>
{#if jumps.length && shown.length > 20}
  <nav class="jumpcol" aria-label={t('library.jump')} style:height="{barHeight}px">
    {#each jumps as j (j.letter)}
      <button disabled={j.id === null} onclick={() => jump(j.id)}>{j.letter}</button>
    {/each}
  </nav>
{/if}
<div class="page" style:--tile="{tile}px">
  {#if error}
    <Notice>{t('library.failed', { error })}</Notice>
  {/if}

  {#if items === null && !error}
    <Skeleton rows={4} label={t('library.loading')} />
  {/if}

  {#if items}
    {#if items.length === 0}
      <p class="dim">{t(`library.none.${type}`)}</p>
    {:else if shown.length === 0}
      <p class="dim">{t(filter.profile === -1 || filter.tag === -1 ? 'library.unknownFilter' : 'library.noMatch', { noun })}</p>
    {:else if view === 'grid'}
      <div class="grid" use:zoom={sizer}>
        {#each visible as i (i.id)}
          {@const st = statusBar(type, i, downloads.has(i.id))}
          <div class="card" id="item-{i.id}">
            <div class="cover">
              <a href={href(i)} tabindex="-1" aria-hidden="true"><Poster src={cover(i)} srcset={coverSet(instance.id, i.id, 'poster', i.versions.poster)} sizes="{settled}px" title={i.title} lift /></a>
              {#if selecting}<label class="pick"><input class="disc" type="checkbox" aria-label={t('files.select', { name: i.title })} checked={selected.includes(i.id)} onclick={(e) => toggle(i.id, e.shiftKey)} /></label>{/if}
              <span class="hovertools">{@render tools(i, 12)}</span>
            </div>
            {#if type === 'sonarr' && i.status === 'ended'}<span class="ended" title={t('lib.state.ended')}></span>{/if}
            <StatusBar kind={st.kind} pct={st.pct} label={`${i.title}: ${type === 'sonarr' ? t('lib.progress', { have: i.files, count: i.episodes }) : st.kind === 'running' ? t('lib.unreleased') : i.info}${i.monitored ? '' : ', ' + t('detail.notMonitored')}`} />
            {#if infos.includes('title')}<a class="title" href={href(i)}>{i.title}</a>{/if}
            {#if infos.includes('monitored')}<span class="small">{t(i.monitored ? 'wanted.monitored' : 'detail.notMonitored')}</span>{/if}
            {#each infoLines(type, type === 'sonarr' ? [...new Set([...infos, 'next'])] : infos, i, cellCtx) as line, n (n)}<span class="dim small">{line}</span>{/each}
            {#if infos.includes('progress')}<span class="dim small" aria-hidden="true">{progressOf(type, i, downloads.get(i.id)?.queued)}</span>{/if}
          </div>
        {/each}
      </div>
    {:else if view === 'overview'}
      <div class="rows">
        {#each visible as i (i.id)}
          {@const st = statusBar(type, i, downloads.has(i.id))}
          <article class="row scrim" id="item-{i.id}">
            <div class="cover">
              <a href={href(i)} tabindex="-1" aria-hidden="true"><Poster src={cover(i)} title={i.title} /></a>
              {#if selecting}<label class="pick"><input class="disc" type="checkbox" aria-label={t('files.select', { name: i.title })} checked={selected.includes(i.id)} onclick={(e) => toggle(i.id, e.shiftKey)} /></label>{/if}
            </div>
            <div class="body">
              <div class="head"><a class="title" href={href(i)}>{i.title}</a>{#if !i.monitored}<span class="badge">{t('detail.notMonitored')}</span>{/if}<span class="rowtools">{@render tools(i)}</span></div>
              {#if i.overview}<p class="plot">{i.overview}</p>{/if}
              <p class="facts dim small">{factsOf(type, i, profileName.get(i.profileId)).join(' · ')}</p>
              {#each infoLines(type, infos.filter((k) => !overviewHas.includes(k)), i, cellCtx) as line, n (n)}<p class="facts dim small">{line}</p>{/each}
              <div class="prog"><StatusBar kind={st.kind} pct={st.pct} label="{i.title}: {progressOf(type, i, downloads.get(i.id)?.queued)}" /><span class="small" class:warn={i.missing} aria-hidden="true">{progressOf(type, i, downloads.get(i.id)?.queued)}</span></div>
            </div>
          </article>
        {/each}
      </div>
    {:else if view === 'fanart'}
      <div class="grid fan" use:zoom={sizer}>
        {#each visible as i (i.id)}
          {@const st = statusBar(type, i, downloads.has(i.id))}
          <div class="card fcard" id="item-{i.id}">
            <a href={href(i)} tabindex="-1" aria-hidden="true"><Poster src={fanartUrl(instance.id, i.id, i.versions.fanart)} srcset={coverSet(instance.id, i.id, 'fanart', i.versions.fanart)} sizes="{settled * 2}px" title={i.title} ratio="16 / 9" lift /></a>
            {#if selecting}<label class="pick"><input class="disc" type="checkbox" aria-label={t('files.select', { name: i.title })} checked={selected.includes(i.id)} onclick={(e) => toggle(i.id, e.shiftKey)} /></label>{/if}
            <div class="cap">
              <a class="title" href={href(i)}>{#if i.logo && !logoBad.includes(`${instance.id}/${i.id}`)}<img class="logo" src={logoUrl(instance.id, i.id, i.versions.clearlogo)} alt="" loading="lazy" onerror={() => (logoBad = [...logoBad, `${instance.id}/${i.id}`])} /><span class="sr">{i.title}</span>{:else}{i.title}{/if}</a>
              <StatusBar kind={st.kind} pct={st.pct} label={`${i.title}: ${progressOf(type, i, downloads.get(i.id)?.queued)}${i.monitored ? '' : ', ' + t('detail.notMonitored')}`} />
            </div>
          </div>
        {/each}
      </div>
    {:else if view === 'banner'}
      <div class="brows">
        {#each visible as i (i.id)}
          {@const st = statusBar(type, i, downloads.has(i.id))}
          <article class="bcard scrim" id="item-{i.id}">
            <div class="cover">
              <a href={href(i)} tabindex="-1" aria-hidden="true"><Poster src={i.banner ? bannerUrl(instance.id, i.id, i.versions.banner) : fanartUrl(instance.id, i.id, i.versions.fanart)} srcset={i.banner ? coverSet(instance.id, i.id, 'banner', i.versions.banner) : coverSet(instance.id, i.id, 'fanart', i.versions.fanart)} sizes="{settled * 6}px" title={i.title} ratio="758 / 140" /></a>
              {#if !i.banner && i.logo && !logoBad.includes(`${instance.id}/${i.id}`)}<img class="blogo" src={logoUrl(instance.id, i.id, i.versions.clearlogo)} alt="" loading="lazy" onerror={() => (logoBad = [...logoBad, `${instance.id}/${i.id}`])} />{/if}
              {#if selecting}<label class="pick"><input class="disc" type="checkbox" aria-label={t('files.select', { name: i.title })} checked={selected.includes(i.id)} onclick={(e) => toggle(i.id, e.shiftKey)} /></label>{/if}
            </div>
            <div class="binfo">
              <a class="title" href={href(i)}>{i.title}</a>
              <span class="small">{factsOf(type, i).join(' · ')}</span>
              <span class="small">{progressOf(type, i, downloads.get(i.id)?.queued)}{nextOf(i) ? ` · ${nextOf(i)}` : ''}</span>
              <StatusBar kind={st.kind} pct={st.pct} label={`${i.title}: ${progressOf(type, i, downloads.get(i.id)?.queued)}${i.monitored ? '' : ', ' + t('detail.notMonitored')}`} />
            </div>
          </article>
        {/each}
      </div>
    {:else if view === 'glass'}
      <div class="grid gl" use:zoom={sizer}>
        {#each visible as i (i.id)}
          {@const st = statusBar(type, i, downloads.has(i.id))}
          <article class="gcard scrim" id="item-{i.id}">
            <img class="gsrc" src={blurUrl(instance.id, i.id, i.versions.fanart)} alt="" loading="lazy" onload={paint} /><canvas class="gbg" aria-hidden="true"></canvas>
            <div class="cover">
              <a href={href(i)} tabindex="-1" aria-hidden="true"><Poster src={cover(i)} title={i.title} lift /></a>
              {#if selecting}<label class="pick"><input class="disc" type="checkbox" aria-label={t('files.select', { name: i.title })} checked={selected.includes(i.id)} onclick={(e) => toggle(i.id, e.shiftKey)} /></label>{/if}
            </div>
            <div class="gbody">
              <a class="title" href={href(i)}>{i.title}</a>
              {#each infoLines(type, infos, i, cellCtx) as line, n (n)}<span class="small">{line}</span>{/each}
              {#if !i.monitored}<span class="small">{t('detail.notMonitored')}</span>{/if}
              <span class="small" class:warn={i.missing} aria-hidden="true">{progressOf(type, i, downloads.get(i.id)?.queued)}</span>
              <StatusBar kind={st.kind} pct={st.pct} label={`${i.title}: ${progressOf(type, i, downloads.get(i.id)?.queued)}${i.monitored ? '' : ', ' + t('detail.notMonitored')}`} />
            </div>
          </article>
        {/each}
      </div>
    {:else if view === 'flip'}
      <div class="grid" use:zoom={sizer}>
        {#each visible as i (i.id)}
          {@const st = statusBar(type, i, downloads.has(i.id))}
          <div class="turn" class:held={held === i.id} id="item-{i.id}" role="presentation" onpointerdown={(e) => press(e, i.id)} onpointerup={release} onpointercancel={release} onpointerleave={release} oncontextmenu={(e) => touch && e.preventDefault()} onclick={click}>
            <div class="inner">
              <div class="face front"><Poster src={cover(i)} srcset={coverSet(instance.id, i.id, 'poster', i.versions.poster)} sizes="{settled}px" title={i.title} /></div>
              <div class="face back scrim">
                <strong class="bname">{i.title}</strong>
                <span class="small">{factsOf(type, i, profileName.get(i.profileId)).join(' · ')}</span>
                {#each infoLines(type, infos.filter((k) => !overviewHas.includes(k)), i, cellCtx) as line, n (n)}<span class="small">{line}</span>{/each}
                {#if i.overview}<p class="plot">{i.overview}</p>{/if}
                <span class="small" class:warn={i.missing} aria-hidden="true">{progressOf(type, i, downloads.get(i.id)?.queued)}</span>
              </div>
            </div>
            {#if selecting}<label class="pick"><input class="disc" type="checkbox" aria-label={t('files.select', { name: i.title })} checked={selected.includes(i.id)} onclick={(e) => toggle(i.id, e.shiftKey)} /></label>{/if}
            <StatusBar kind={st.kind} pct={st.pct} label={`${i.title}: ${progressOf(type, i, downloads.get(i.id)?.queued)}${i.monitored ? '' : ', ' + t('detail.notMonitored')}`} />
            <a class="title" href={href(i)}>{i.title}</a>
          </div>
        {/each}
      </div>
    {:else if view === 'shelf'}
      <div class="shelf" use:zoom={sizer} onloadcapture={tint}>
        {#each visible as i (i.id)}
          <div class="book" id="item-{i.id}">
            <a class="spine" href={href(i)}><span class="stitle">{i.title}</span></a>
            <a class="open" href={href(i)} tabindex="-1" aria-hidden="true"><Poster src={cover(i)} title={i.title} /></a>
            {#if selecting}<label class="pick"><input class="disc" type="checkbox" aria-label={t('files.select', { name: i.title })} checked={selected.includes(i.id)} onclick={(e) => toggle(i.id, e.shiftKey)} /></label>{/if}
          </div>
        {/each}
      </div>
    {:else}
      <div class="tablewrap">
        <table class="list">
          <thead>
            <tr>
              {#if selecting}<th class="sel"></th>{/if}<th></th>
              {#each shownColumns as c (c.key)}
                {#if c.key === 'actions'}<th><span class="sr">{c.label}</span></th>{:else}<SortHead label={c.label} by={c.sort ? sortField(c.key) : undefined} sort={sortKey} ascending={direction === 'asc'} onsort={(key) => sortBy(key as typeof sortKey)} />{/if}
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each visible as i (i.id)}
              <tr id="item-{i.id}">
                {#if selecting}<td class="sel"><label class="hit"><input type="checkbox" aria-label={t('files.select', { name: i.title })} checked={selected.includes(i.id)} onclick={(e) => toggle(i.id, e.shiftKey)} /></label></td>{/if}
                <td class="thumb"><Poster src={cover(i)} title={i.title} width="36px" /></td>
                {#each shownColumns as c (c.key)}
                  {#if c.key === 'title'}
                    <td class="name" data-label={t('lib.col.title')}><a href={href(i)}>{i.title}</a>{#if !i.monitored} <span class="badge">{t('detail.notMonitored')}</span>{/if}</td>
                  {:else if c.key === 'actions'}
                    <td class="nw acts">{@render tools(i)}</td>
                  {:else}
                    <td class="nw" data-label={c.label}><span class:warn={(c.key === 'episodes' || c.key === 'status') && i.missing} class:dl={downloads.has(i.id) && (c.key === 'episodes' || c.key === 'status')}>{cellText(type, c.key, i, cellCtx)}</span></td>
                  {/if}
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
    {#if shown.length > limit}
      {#key limit}<div class="more" use:more></div>{/key}
    {/if}
    <div class="summary">
      <ul class="legend" aria-label={t('library.legend')}>
        {#each legendOf(type) as l}<li><span class="swatch {l.kind}"></span>{l.label}</li>{/each}
      </ul>
      {#each statsColumns(type, libraryStats(shown)) as column, n (n)}
        <dl>{#each column as c}<dt>{c.label}</dt><dd>{c.value}</dd>{/each}</dl>
      {/each}
    </div>
  {/if}
</div>
</div>
</div>

{#if selecting}
  <BulkBar label={t('library.selection')}>
    <button class="btn" disabled={!selected.length} onclick={() => askEdit()}>{t('library.editDots')}</button>
    <button class="btn warnish" disabled={!selected.length} onclick={() => (renaming = true)}>{t('library.renameFiles')}</button>
    <button class="btn" disabled={!selected.length} onclick={askTags}>{t('library.setTags')}</button>
    {#if type === 'sonarr'}<button class="btn" disabled={!selected.length} onclick={() => ((monitorHow = ''), (monitoring = true))}>{t('library.updateMonitoring')}</button>{/if}
    <button class="btn danger apart" disabled={!selected.length} onclick={askDelete}>{t('library.deleteDots')}</button>
    <strong>{t(`library.selected.${type}`, { count: selected.length })}</strong>
  </BulkBar>
{/if}

<Dialog bind:open={filtering} title={t('library.customFilters')}>
  <label class="field"><span>{t('library.searchTitle')}</span><input class="input" type="search" bind:value={filter.query} /></label>
  {@render conditionFields(filter)}
  {#if saved.length}
    <h3>{t('library.savedFilters')}</h3>
    {#each saved as f (f.id)}
      <div class="savedrow">
        <span>{f.name}</span>
        <button class="btn ghost row" title={t('collection.editOf', { title: f.name })} aria-label={t('collection.editOf', { title: f.name })} onclick={() => askFilter(f)}><Icon name="edit" size={16} /></button>
        <button class="btn ghost row" title={t('library.deleteOf', { name: f.name })} aria-label={t('library.deleteOf', { name: f.name })} onclick={() => dropFilter(f)}><Icon name="trash" size={16} /></button>
      </div>
    {/each}
  {/if}
  <div class="actions">
    <button class="btn left" onclick={() => askFilter()}>{t('library.saveFilter')}</button>
    <button class="btn" onclick={() => (filtering = false)}>{t('common.close')}</button>
  </div>
</Dialog>

<Dialog bind:open={optioning} title={view === 'table' ? t('library.tableOptions') : t('library.posterOptions')}>
  {#if view === 'table'}
    <div class="field"><label class="check"><input type="checkbox" checked={infos.includes('search')} onchange={() => showInfo('search')} />{t('lib.show.search')}</label><small class="dim">{t('lib.showHelp.search')}</small></div>
    <p class="dim">{t('library.columnsHint')}</p>
    <ul class="colpick">
      {#each cols as k, n (k)}
        {@const c = columnsOf(type).find((x) => x.key === k)}
        {#if c}
          <li>
            <label class="check"><input type="checkbox" checked disabled={k === 'title'} onchange={() => setColumns(toggleColumn(type, cols, k))} />{c.label}</label>
            <button class="btn tool small ghost" aria-label={t('library.moveUp', { name: c.label })} disabled={n === 0} onclick={() => setColumns(moveColumn(cols, k, -1))}><Icon name="chevron" size={14} /></button>
            <button class="btn tool small ghost down" aria-label={t('library.moveDown', { name: c.label })} disabled={n === cols.length - 1} onclick={() => setColumns(moveColumn(cols, k, 1))}><Icon name="chevron" size={14} /></button>
          </li>
        {/if}
      {/each}
      {#each columnsOf(type).filter((c) => !cols.includes(c.key)) as c (c.key)}
        <li><label class="check"><input type="checkbox" onchange={() => setColumns(toggleColumn(type, cols, c.key))} />{c.label}</label></li>
      {/each}
    </ul>
  {:else}
    {#if sized}
      <label class="field slim">
        <span>{t('lib.posterSize')}</span>
        <select class="input" value={posterSize(tile)} onchange={(e) => (tile = posterSizes[e.currentTarget.value as PosterSize])}>
          {#each ['small', 'medium', 'large'] as const as s (s)}<option value={s}>{t(`lib.poster.${s}`)}</option>{/each}
        </select>
      </label>
    {/if}
    {#each infoOptions(type, view === 'grid') as o (o.key)}
      <div class="field">
        <label class="check"><input type="checkbox" checked={infos.includes(o.key)} onchange={() => showInfo(o.key)} />{o.label}</label>
        {#if o.help}<small class="dim">{o.help}</small>{/if}
      </div>
    {/each}
  {/if}
  <div class="actions"><button class="btn" onclick={() => (optioning = false)}>{t('common.close')}</button></div>
</Dialog>

<ConfirmDialog bind:open={naming} title={draftId ? t('library.editFilter') : t('library.saveFilterTitle')} label={t('files.save')} onconfirm={keepFilter}>
  <label class="field">
    <span>{t('common.name')}</span>
    <input class="input" bind:value={draftName} />
  </label>
  {@render conditionFields(draft, draftFrom?.conditions)}
</ConfirmDialog>

<ConfirmDialog bind:open={searchingAll} title={t('library.searchMissingAsk', { noun })} label={t('add.search')} onconfirm={searchAllMissing}>
  <p>{t(`library.searchMissingHint.${type}`, { name: instance.name || instance.id })}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={editing} title={t('collection.editOf', { title: count(targets.length) })} label={t('library.applyTo', { title: count(targets.length) })} onconfirm={apply}>
  <label class="field">
    <span>{t('wanted.monitored')}</span>
    <select class="input" bind:value={monitor}>
      <option value="">{t('library.noChange')}</option>
      <option value="yes">{t('wanted.monitored')}</option>
      <option value="no">{t('episode.notMonitored')}</option>
    </select>
  </label>
  <label class="field">
    <span>{t('lib.col.profile')}</span>
    <select class="input" bind:value={profile}>
      <option value={0}>{t('library.noChange')}</option>
      {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
    </select>
  </label>
  <label class="field">
    <span>{t('add.rootFolder')}</span>
    <select class="input" bind:value={rootFolder}>
      <option value="">{t('library.noChange')}</option>
      {#each folders as f (f.id)}<option value={f.path}>{f.path}</option>{/each}
    </select>
  </label>
  {#if foldersError}<Notice>{t('library.foldersFailed', { error: foldersError })}</Notice>{/if}
  {#if rootFolder}
    <label class="check"><input type="checkbox" bind:checked={moveFiles} />{t('library.moveFiles')}</label>
  {/if}
  {#if type === 'sonarr'}
    <label class="field">
      <span>{t('lib.col.monitorNew')}</span>
      <select class="input" bind:value={monitorNew}>
        <option value="">{t('library.noChange')}</option>
        {#each newItems as m (m)}<option value={m}>{t(`list.monitorNewItems.${m}`)}</option>{/each}
      </select>
    </label>
    <label class="field">
      <span>{t('lib.col.type')}</span>
      <select class="input" bind:value={seriesType}>
        <option value="">{t('library.noChange')}</option>
        <option value="standard">{t('lib.state.standard')}</option>
        <option value="daily">{t('lib.state.daily')}</option>
        <option value="anime">{t('lib.state.anime')}</option>
      </select>
    </label>
    <label class="field">
      <span>{t('add.seasonFolders')}</span>
      <select class="input" bind:value={seasonFolder}>
        <option value="">{t('library.noChange')}</option>
        <option value="yes">{t('lib.yes')}</option>
        <option value="no">{t('lib.no')}</option>
      </select>
    </label>
  {:else}
    <label class="field">
      <span>{t('lib.col.minAvailability')}</span>
      <select class="input" bind:value={minAvailability}>
        <option value="">{t('library.noChange')}</option>
        <option value="announced">{t('lib.state.announced')}</option>
        <option value="inCinemas">{t('lib.state.inCinemas')}</option>
        <option value="released">{t('lib.state.released')}</option>
      </select>
    </label>
  {/if}
  <label class="field">
    <span>{t('lib.col.tags')}</span>
    <select class="input" bind:value={tagMode}>
      <option value="">{t('library.noChange')}</option>
      <option value="add">{t('library.tagsAdd')}</option>
      <option value="remove">{t('library.tagsRemove')}</option>
      <option value="replace">{t('library.tagsReplace')}</option>
    </select>
  </label>
  {#if tagMode}
    <div class="field"><span></span><TagInput base={apiBase(instance.id, instance.type)} bind:tags bind:value={tagIds} /></div>
  {/if}
</ConfirmDialog>

<ConfirmDialog bind:open={tagging} title={t('library.setTagsOf', { title: count(selected.length) })} label={t('library.applyTags')} onconfirm={applyTags}>
  <label class="field">
    <span>{t('import.mode')}</span>
    <select class="input" bind:value={tagMode}>
      <option value="add">{t('library.tagsAdd')}</option>
      <option value="remove">{t('library.tagsRemove')}</option>
      <option value="replace">{t('library.tagsReplace')}</option>
    </select>
  </label>
  <div class="field"><span>{t('lib.col.tags')}</span><TagInput base={apiBase(instance.id, instance.type)} bind:tags bind:value={tagIds} /></div>
</ConfirmDialog>

<ConfirmDialog bind:open={monitoring} title={t('library.updateMonitoringOf', { title: count(selected.length) })} label={t('library.updateMonitoringRun')} onconfirm={updateMonitoring}>
  <p>{t('library.monitoringHint', { title: count(selected.length) })}</p>
  <div class="field">
    <span><label for="bulk-monitor">{t('add.monitor')}</label> <Explain topic="monitor" /></span>
    <select id="bulk-monitor" class="input" bind:value={monitorHow}>
      <option value="">{t('monitoring.chooseOption')}</option>
      {#each monitorOptions as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
    </select>
  </div>
</ConfirmDialog>

<BulkRenameDialog bind:open={renaming} {type} instance={instance.id} ids={selected} titles={new Map((items ?? []).map((i) => [i.id, i.title]))} />

<ParseDialog bind:open={parsing} {type} instance={instance.id} />
<ImportDialog bind:open={importOpen} {instance} />

<ConfirmDialog bind:open={deleting} title={t('library.deleteAsk', { title: count(selected.length) })} label={t('library.deleteOf', { name: count(selected.length) })} danger onconfirm={removeSelected}>
  <p>{t('library.removedFrom', { title: count(selected.length), name: instance.name || instance.id })}</p>
  <label class="check"><input type="checkbox" bind:checked={exclusion} />{t('detail.exclusion')}</label>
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
    width: clamp(90px, 8vw, 160px);
    min-height: calc(var(--tap) - 4px);
  }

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

  .acts {
    text-align: right;
  }

  .optbtn {
    width: var(--tap);
    padding: 0;
  }

  .dl {
    color: var(--dl);
  }

  .ended {
    position: absolute;
    top: 0;
    right: 0;
    border-width: 0 25px 25px 0;
    border-style: solid;
    border-color: transparent var(--err) transparent transparent;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1) var(--s4);
    margin: 0;
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    list-style: none;
    font-size: var(--fs-s);
    color: var(--txt);
  }

  .legend li {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  .swatch {
    width: 12px;
    height: 12px;
    border-radius: 3px;
    background: var(--dim);
  }

  .swatch.complete {
    background: var(--fill-ok);
  }

  .swatch.running {
    background: var(--fill-acc);
  }

  .swatch.missing {
    background: var(--fill-err);
  }

  .swatch.unmonitored {
    background: var(--fill-warn);
  }

  .swatch.unmonitoredDone {
    background: var(--dim);
    opacity: 0.6;
  }

  .swatch.downloading {
    background: var(--fill-dl);
  }

  .swatch.unreleased {
    background: var(--fill-acc);
  }

  .colpick {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    max-height: 50vh;
    margin: 0 0 var(--s3);
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  .colpick li {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  .colpick .check {
    flex: 1;
  }

  .colpick .down :global(svg) {
    transform: rotate(180deg);
  }

  .jumpcol {
    align-self: flex-start;
    position: sticky;
    top: calc(var(--top) + var(--s4));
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

  .selecting {
    padding-bottom: 80px;
  }

  .savedrow {
    display: flex;
    gap: var(--s2);
  }

  .savedrow span {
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
    contain-intrinsic-size: auto 170px;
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

  .sel input {
    flex: none;
    width: 22px;
    height: 22px;
    accent-color: var(--acc);
  }

  .cover {
    position: relative;
  }

  .hovertools {
    display: none;
  }

  @media (hover: hover) {
    .hovertools {
      position: absolute;
      bottom: 10px;
      left: 10px;
      display: flex;
      border-radius: 4px;
      padding: 1px 7px;
      background: var(--controls);
      color: var(--controls-txt);
      opacity: 0;
      transition: opacity var(--dur) var(--ease);
    }

    .cover:hover .hovertools,
    .hovertools:focus-within {
      opacity: 1;
    }

    .hovertools .tool {
      min-width: 22px;
      min-height: 18px;
      padding: 0;
      color: inherit;
    }

    .hovertools .tool:hover {
      background: none;
      color: var(--app);
    }
  }

  .rowtools {
    display: flex;
    margin-left: auto;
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
    width: 20px;
    height: 20px;
    margin: 0;
    border: 2px solid var(--disc-line);
    border-radius: 50%;
    appearance: none;
    background: var(--disc) center / 12px no-repeat;
  }

  .disc:checked {
    border-color: var(--acc);
    background-color: var(--acc);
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

  .apart {
    margin-left: 40px;
  }

  @media (max-width: 768px) {
    .apart {
      margin-left: 0;
    }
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

    .nw[data-label] {
      white-space: normal;
      hyphens: auto;
    }

    .tablewrap td[data-label]::before {
      display: block;
      flex: none;
      overflow: hidden;
      font-size: var(--fs-s);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tablewrap td.name {
      grid-column: 1 / -1;
      font-size: var(--fs-l);
    }

    .tablewrap td.name::before {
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
