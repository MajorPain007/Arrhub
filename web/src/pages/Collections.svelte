<script lang="ts">
  import { picker } from '../lib/picker.ts';
  import { t } from '../lib/i18n.ts';
  import AddDialog from '../components/AddDialog.svelte';
  import BulkBar from '../components/BulkBar.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Dialog from '../components/Dialog.svelte';
  import Empty from '../components/Empty.svelte';
  import Icon from '../components/Icon.svelte';
  import Menu from '../components/Menu.svelte';
  import MenuItem from '../components/MenuItem.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import TagInput from '../components/TagInput.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { posterUrl, send } from '../lib/activity.ts';
  import { stateText } from '../lib/facts.ts';
  import { addUrls, availabilities, hostedPoster, lookupResults, type Folder, type Result } from '../lib/add.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { collectionEditCall, collectionRows, collectionsEditCall, collectionsUrl, libraryByTmdb, type CollectionChange, type CollectionMovie, type CollectionRow } from '../lib/collections.ts';
  import type { Instance } from '../lib/instances.ts';
  import { bulkEditCall, posterSizes, type Named, type PosterSize, type Tag } from '../lib/library.ts';
  import { apiBase } from '../lib/system.ts';
  import { detailHref } from '../lib/router.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { command } from '../lib/wanted.ts';

  type Movie = { id: number; tmdbId: number; monitored: boolean; hasFile: boolean };

  let { instance }: { instance: Instance } = $props();
  const urls = $derived(addUrls('radarr', instance.id));
  let rows = $state<CollectionRow[] | null>(null);
  let library = $state<Movie[]>([]);
  let error = $state('');
  let busy = $state(false);
  let editing = $state<CollectionRow | null>(null);
  let editOpen = $state(false);
  let profiles = $state<Named[]>([]);
  let folders = $state<Folder[]>([]);
  let tags = $state<Tag[]>([]);
  let draft = $state({ monitored: false, qualityProfileId: 0, rootFolderPath: '', minimumAvailability: 'announced', searchOnAdd: false, tags: [] as number[] });
  let optioning = $state(false);
  let chosen = $state<number[]>([]);
  const nothing = { monitored: '', monitorMovies: '', profile: '', availability: '', folder: '', search: '' };
  let change = $state({ ...nothing });
  const optionsKey = 'arrhub.collections';
  let options = $state(keptOptions());
  let picked = $state<Result | null>(null);
  let addOpen = $state(false);

  function keptOptions() {
    const fresh = { size: 'medium', bar: true, details: true, overview: true, posters: true };
    try {
      return { ...fresh, ...(JSON.parse(localStorage.getItem(optionsKey) ?? '{}') as Partial<typeof fresh>) };
    } catch {
      return fresh;
    }
  }

  function setOption(next: Partial<typeof options>) {
    options = { ...options, ...next };
    localStorage.setItem(optionsKey, JSON.stringify(options));
  }

  let ids = $derived(libraryByTmdb(library));

  async function load() {
    try {
      const [raw, movies, names, roots] = await Promise.all([request<Record<string, unknown>[]>('GET', collectionsUrl(instance.id)), request<Movie[]>('GET', `/api/i/${encodeURIComponent(instance.id)}/api/v3/movie`), request<Named[]>('GET', urls.profiles), request<Folder[]>('GET', urls.rootFolders)]);
      profiles = names;
      folders = roots;
      rows = collectionRows(raw);
      library = movies;
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  $effect(() => {
    void load();
  });

  async function act(run: () => Promise<void>, done: string) {
    busy = true;
    try {
      await run();
      toast(done);
      await load();
    } catch (e) {
      toast(messageOf(e));
    } finally {
      busy = false;
    }
  }

  const toggle = (row: CollectionRow) =>
    act(async () => {
      const call = collectionEditCall(instance.id, row, { monitored: !row.monitored });
      await request(call.method, call.path, call.body);
    }, t(row.monitored ? 'collection.nowUnmonitored' : 'collection.nowMonitored', { title: row.title }));

  const toggleMovie = (id: number, monitored: boolean) =>
    act(() => send(bulkEditCall('radarr', instance.id, [id], { monitored })), t('collection.updated'));

  function update() {
    const next: CollectionChange = {
      ...(change.monitored && { monitored: change.monitored === 'yes' }),
      ...(change.monitorMovies && { monitorMovies: change.monitorMovies === 'yes' }),
      ...(change.profile && { qualityProfileId: Number(change.profile) }),
      ...(change.availability && { minimumAvailability: change.availability }),
      ...(change.folder && { rootFolderPath: change.folder }),
      ...(change.search && { searchOnAdd: change.search === 'yes' }),
    };
    return act(async () => {
      await send(collectionsEditCall(instance.id, chosen, next));
      change = { ...nothing };
    }, t('collection.updated'));
  }

  async function edit(row: CollectionRow) {
    editing = row;
    draft = { monitored: row.monitored, qualityProfileId: row.qualityProfileId, rootFolderPath: row.rootFolderPath, minimumAvailability: row.minimumAvailability || 'announced', searchOnAdd: row.searchOnAdd, tags: [...row.tags] };
    editOpen = true;
    try {
      tags = await request<Tag[]>('GET', urls.tags);
    } catch (e) {
      toast(messageOf(e));
    }
  }

  async function save() {
    const call = collectionEditCall(instance.id, editing!, draft);
    await request(call.method, call.path, call.body);
    toast(t('collection.saved', { title: editing!.title }));
    await load();
  }

  const refresh = () => act(() => send(command(instance.id, { name: 'RefreshCollections' })), t('collection.refreshStarted'));

  const only = { all: () => true, missing: (r: CollectionRow) => r.missing > 0, complete: (r: CollectionRow) => r.missing === 0 };
  let filter = $state<keyof typeof only>('all');
  let sort = $state<'title' | 'missing'>('title');
  let down = $state(false);
  let sorted = $derived(sort === 'title' ? (rows ?? []) : [...(rows ?? [])].sort((a, b) => a.missing - b.missing));
  let shown = $derived((down ? [...sorted].reverse() : sorted).filter(only[filter]));
  let every = $derived(shown.length > 0 && shown.every((r) => chosen.includes(r.id)));

  function sortBy(next: typeof sort) {
    down = sort === next && !down;
    sort = next;
  }

  const pick = picker<number>();
  const tick = (id: number, shift: boolean) => (chosen = pick(chosen, shown.map((r) => r.id), id, shift));
  let states = $derived(new Map(library.map((m) => [m.tmdbId, m])));
  const posterOf = (m: CollectionMovie, id?: number) => id ? posterUrl({ instance: instance.id, movieId: id }) : hostedPoster(m.raw.images);

  function add(m: CollectionMovie) {
    picked = lookupResults('radarr', [m.raw], instance.id)[0] ?? null;
    addOpen = picked !== null;
  }
</script>

<Toolbar
  label={t('menu.collections')}
  actions={[
    { label: t('collection.refresh'), icon: 'refresh', disabled: busy, onclick: refresh },
    { label: t(every ? 'library.unselectAll' : 'library.selectAll'), icon: 'selectAll', disabled: !shown.length, onclick: () => (chosen = every ? [] : shown.map((r) => r.id)) },
    { label: t('calendar.options'), icon: 'posters', end: true, onclick: () => (optioning = true) },
  ]}
>
  <Menu label={t('library.sort')} icon="sort" iconly>
    <MenuItem label={t('discover.sort.title')} on={sort === 'title'} order={down ? 'desc' : 'asc'} onclick={() => sortBy('title')} />
    <MenuItem label={t('calendar.status.missing')} on={sort === 'missing'} order={down ? 'desc' : 'asc'} onclick={() => sortBy('missing')} />
  </Menu>
  <Menu label={t('wanted.filter')} icon="filter" iconly active={filter !== 'all'}>
    <MenuItem label={t('lib.quick.all')} on={filter === 'all'} onclick={() => (filter = 'all')} />
    <MenuItem label={t('calendar.status.missing')} on={filter === 'missing'} onclick={() => (filter = 'missing')} />
    <MenuItem label={t('collection.complete')} on={filter === 'complete'} onclick={() => (filter = 'complete')} />
  </Menu>
</Toolbar>

<div class="page">
  {#if error}<Notice>{t('collection.failed', { error })}</Notice>{/if}
  {#if rows === null && !error}<Skeleton rows={3} label={t('collection.loading')} />{/if}
  {#if rows && rows.length === 0}<Empty icon="inbox" text={t('collection.empty')} />{/if}

  {#each shown as row (row.id)}
    <section class="collection">
      <h3>
        <input type="checkbox" checked={chosen.includes(row.id)} aria-label={t('library.selectOf', { title: row.title })} onclick={(e) => tick(row.id, e.shiftKey)} />
        <button class="mark" aria-pressed={row.monitored} title={t(row.monitored ? 'detail.unmonitorOf' : 'detail.monitorOf', { name: row.title })} aria-label={t(row.monitored ? 'detail.unmonitorOf' : 'detail.monitorOf', { name: row.title })} disabled={busy} onclick={() => toggle(row)}><Icon name={row.monitored ? 'bookmark' : 'unmonitored'} size={25} /></button>
        <span>{row.title}</span>
        <button class="mark" title={t('common.edit')} aria-label={t('collection.editOf', { title: row.title })} disabled={busy} onclick={() => edit(row)}><Icon name="edit" size={12} /></button>
      </h3>
      <div class="body">
        {#if options.details}
          <p class="chips">
            <span class="chip"><Icon name="disk" size={13} />{t('collection.missing', { count: row.missing })}</span>
            <span class="chip"><Icon name="user" size={13} />{profiles.find((p) => p.id === row.qualityProfileId)?.name ?? ''}</span>
            <span class="chip"><Icon name="folder" size={13} />{row.rootFolderPath}</span>
            {#if row.genres.length}<span class="chip"><Icon name="genres" size={13} />{row.genres.join(', ')}</span>{/if}
          </p>
        {/if}
        {#if options.overview && row.overview}<p class="overview">{row.overview}</p>{/if}
        {#if options.posters}
          <ul class="movies" style:--tile="{posterSizes[options.size as PosterSize]}px">
            {#each row.movies as m, n (n)}
              {@const id = m.isExisting ? ids.get(m.tmdbId) : undefined}
              {@const mine = states.get(m.tmdbId)}
              {@const label = `${m.title}${m.year ? ` (${m.year})` : ''}`}
              <li>
                {#if id && mine}
                  <a href={detailHref(instance.id, id)} title={label} aria-label={label}><Poster src={posterOf(m, id)} title={m.title} caption /></a>
                  <button class="mark corner" title={t(mine.monitored ? 'detail.unmonitorOf' : 'detail.monitorOf', { name: m.title })} aria-label={t(mine.monitored ? 'detail.unmonitorOf' : 'detail.monitorOf', { name: m.title })} disabled={busy} onclick={() => toggleMovie(id, !mine.monitored)}><Icon name={mine.monitored ? 'bookmark' : 'unmonitored'} size={20} /></button>
                  <span class="state" class:ok={mine.hasFile} class:slimbar={!options.bar}>{#if options.bar}{t(mine.hasFile ? 'calendar.status.downloaded' : 'calendar.status.missing')}{/if}</span>
                {:else}
                  <button class="absent" disabled={busy || m.isExisting} title={label} aria-label="{t('add.add')}: {label}" onclick={() => add(m)}><Poster src={posterOf(m)} title={m.title} caption /><span class="name">{label}</span></button>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </section>
  {/each}
</div>

{#snippet yesno(label: string, key: 'monitored' | 'monitorMovies' | 'search', yes: string, no: string)}
  <label>{label}<select class="input" disabled={!chosen.length} bind:value={change[key]}><option value="">{t('common.noChange')}</option><option value="yes">{yes}</option><option value="no">{no}</option></select></label>
{/snippet}

{#if rows?.length}
  <BulkBar label={t('library.selection')}>
    {@render yesno(t('collection.monitor'), 'monitored', t('wanted.monitored'), t('calendar.status.unmonitored'))}
    {@render yesno(t('collection.monitorMovies'), 'monitorMovies', t('wanted.monitored'), t('calendar.status.unmonitored'))}
    <label>{t('lib.col.profile')}<select class="input" disabled={!chosen.length} bind:value={change.profile}><option value="">{t('common.noChange')}</option>{#each profiles as p (p.id)}<option value={String(p.id)}>{p.name}</option>{/each}</select></label>
    <label>{t('lib.col.minAvailability')}<select class="input" disabled={!chosen.length} bind:value={change.availability}><option value="">{t('common.noChange')}</option>{#each availabilities as a (a)}<option value={a}>{stateText(a)}</option>{/each}</select></label>
    <label>{t('add.rootFolder')}<select class="input" disabled={!chosen.length} bind:value={change.folder}><option value="">{t('common.noChange')}</option>{#each folders as f (f.id)}<option value={f.path}>{f.path}</option>{/each}</select></label>
    {@render yesno(t('collection.searchMovies'), 'search', t('common.yes'), t('common.no'))}
    <div class="end">
      {t('collection.selected', { count: chosen.length })}
      <button class="btn primary" disabled={!chosen.length || busy || !Object.values(change).some(Boolean)} onclick={update}>{t('collection.update')}</button>
    </div>
  </BulkBar>
{/if}

<Dialog bind:open={optioning} title={t('collection.options')}>
  <label class="field slim">
    <span>{t('lib.posterSize')}</span>
    <select class="input" value={options.size} onchange={(e) => setOption({ size: e.currentTarget.value })}>
      {#each ['small', 'medium', 'large'] as const as s (s)}<option value={s}>{t(`lib.poster.${s}`)}</option>{/each}
    </select>
  </label>
  <div class="field slim"><label class="check"><input type="checkbox" checked={options.bar} onchange={(e) => setOption({ bar: e.currentTarget.checked })} />{t('lib.show.progress')}</label><small class="dim">{t('lib.showHelp.progress')}</small></div>
  {#each ['details', 'overview', 'posters'] as const as k (k)}
    <div class="field slim"><label class="check"><input type="checkbox" checked={options[k]} onchange={(e) => setOption({ [k]: e.currentTarget.checked })} />{t(`collection.${k}`)}</label><small class="dim">{t(`collection.${k}Help`)}</small></div>
  {/each}
  <div class="actions"><button class="btn" onclick={() => (optioning = false)}>{t('common.close')}</button></div>
</Dialog>

<AddDialog bind:open={addOpen} {instance} result={picked} />

<ConfirmDialog bind:open={editOpen} title={t('collection.editOf', { title: editing?.title ?? '' })} label={t('files.save')} plain onconfirm={save}>
  <div class="split">
    <div class="cover"><Poster src={hostedPoster(editing?.raw.images)} title={editing?.title ?? ''} /></div>
    <div>
      <p>{editing?.overview ?? ''}</p>
      <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.monitored} />{t('wanted.monitored')}</label><small class="dim">{t('collection.monitoredHelp')}</small></div>
      <label class="field">
        <span>{t('lib.col.minAvailability')}</span>
        <select class="input" bind:value={draft.minimumAvailability}>
          {#each availabilities as a (a)}<option value={a}>{stateText(a)}</option>{/each}
        </select>
      </label>
      <label class="field">
        <span>{t('lib.col.profile')}</span>
        <select class="input" bind:value={draft.qualityProfileId}>
          {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
        </select>
      </label>
      <label class="field">
        <span>{t('add.rootFolder')}</span>
        <select class="input" bind:value={draft.rootFolderPath}>
          {#each folders as f (f.id)}<option value={f.path}>{f.path}</option>{/each}
          {#if draft.rootFolderPath && !folders.some((f) => f.path === draft.rootFolderPath)}<option value={draft.rootFolderPath}>{draft.rootFolderPath}</option>{/if}
        </select>
      </label>
      <div class="field"><span>{t('lib.col.tags')}</span><TagInput base={apiBase(instance.id, 'radarr')} bind:tags bind:value={draft.tags} /></div>
      <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.searchOnAdd} />{t('collection.searchOnAdd')}</label><small class="dim">{t('collection.searchOnAddHelp')}</small></div>
    </div>
  </div>
</ConfirmDialog>

<style>
  .collection {
    margin-bottom: 20px;
  }

  .body {
    padding-left: 30px;
  }

  h3 {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 0;
    font-size: 30px;
    font-weight: 300;
    line-height: 40px;
    overflow-wrap: anywhere;
  }

  h3 input {
    margin: 0;
  }

  .mark {
    display: inline-flex;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
  }

  .mark:hover {
    color: var(--acc);
  }

  .mark:disabled {
    opacity: 0.4;
    cursor: default;
  }

  h3 span + .mark {
    margin: -14px -4px -14px -11px;
    padding: 14px 4px;
  }

  .corner {
    position: absolute;
    top: 10px;
    left: 7px;
    color: var(--tag-txt);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin: 0 0 11px;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 1px 6px;
    border-radius: 2px;
    background: var(--label, var(--hover));
    color: var(--hero-txt);
    font-size: 15px;
    font-weight: 300;
    line-height: 19px;
  }

  .overview {
    display: -webkit-box;
    margin: 0 0 6px;
    overflow: hidden;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .movies {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .movies li {
    position: relative;
    width: var(--tile);
    overflow: hidden;
    border-radius: 5px;
  }

  .movies a,
  .absent {
    position: relative;
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .name {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 5px;
    background: var(--hero-shade);
    color: var(--hero-txt);
    font-size: 15px;
    font-weight: 700;
    opacity: 0;
  }

  .absent:is(:hover, :focus-visible) .name {
    opacity: 1;
  }

  .state {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    background: var(--err);
    color: var(--on-acc);
    font-size: var(--fs-s);
    line-height: 15px;
    text-align: center;
  }

  .state.ok {
    background: var(--ok);
  }

  .slimbar {
    height: 5px;
  }

  .split {
    display: grid;
    grid-template-columns: 180px minmax(0, 1fr);
    gap: 20px;
  }

  .split p {
    margin: 0 0 20px;
  }

  @media (max-width: 768px) {
    .body {
      padding-left: 0;
    }

    h3 {
      font-size: 20px;
      line-height: 1.4;
    }

    .split {
      grid-template-columns: minmax(0, 1fr);
    }

    .cover {
      display: none;
    }
  }
</style>
