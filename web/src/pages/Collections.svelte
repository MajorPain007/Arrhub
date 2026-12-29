<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import AddDialog from '../components/AddDialog.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Empty from '../components/Empty.svelte';
  import Icon from '../components/Icon.svelte';
  import Menu from '../components/Menu.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { posterUrl, send } from '../lib/activity.ts';
  import { stateText } from '../lib/facts.ts';
  import { addUrls, availabilities, lookupResults, type Folder, type Result } from '../lib/add.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { collectionEditCall, collectionRows, collectionSearchCall, collectionsUrl, libraryByTmdb, type CollectionMovie, type CollectionRow } from '../lib/collections.ts';
  import type { Instance } from '../lib/instances.ts';
  import type { Named } from '../lib/library.ts';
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
  let draft = $state({ monitored: false, qualityProfileId: 0, rootFolderPath: '', minimumAvailability: 'announced', searchOnAdd: false });
  let picked = $state<Result | null>(null);
  let addOpen = $state(false);

  let ids = $derived(libraryByTmdb(library));

  async function load() {
    try {
      const [raw, movies, names] = await Promise.all([request<Record<string, unknown>[]>('GET', collectionsUrl(instance.id)), request<Movie[]>('GET', `/api/i/${encodeURIComponent(instance.id)}/api/v3/movie`), request<Named[]>('GET', urls.profiles)]);
      profiles = names;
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

  const searchFor = (row: CollectionRow) => {
    const call = collectionSearchCall(instance.id, row, library);
    return call ? act(() => send(call), t('wanted.searchStartedFor', { title: row.title })) : undefined;
  };

  async function edit(row: CollectionRow) {
    editing = row;
    draft = { monitored: row.monitored, qualityProfileId: row.qualityProfileId, rootFolderPath: row.rootFolderPath, minimumAvailability: row.minimumAvailability || 'announced', searchOnAdd: row.searchOnAdd };
    editOpen = true;
    try {
      folders = await request<Folder[]>('GET', urls.rootFolders);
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
  let shown = $derived((rows ?? []).filter(only[filter]));
  let states = $derived(new Map(library.map((m) => [m.tmdbId, m])));
  const posterOf = (m: CollectionMovie, id?: number) => id ? posterUrl({ instance: instance.id, movieId: id }) : lookupResults('radarr', [m.raw], instance.id)[0]?.poster ?? '';

  function add(m: CollectionMovie) {
    picked = lookupResults('radarr', [m.raw], instance.id)[0] ?? null;
    addOpen = picked !== null;
  }
</script>

<Toolbar label={t('menu.collections')} actions={[{ label: t('collection.refresh'), icon: 'refresh', disabled: busy, onclick: refresh }]}>
  <Menu label={t('wanted.filter')} icon="filter" iconly>
    <button class="btn" class:primary={filter === 'all'} aria-pressed={filter === 'all'} onclick={() => (filter = 'all')}>{t('lib.quick.all')}</button>
    <button class="btn" class:primary={filter === 'missing'} aria-pressed={filter === 'missing'} onclick={() => (filter = 'missing')}>{t('calendar.status.missing')}</button>
    <button class="btn" class:primary={filter === 'complete'} aria-pressed={filter === 'complete'} onclick={() => (filter = 'complete')}>{t('collection.complete')}</button>
  </Menu>
</Toolbar>

<div class="page">
  {#if error}<Notice>{t('collection.failed', { error })}</Notice>{/if}
  {#if rows === null && !error}<Skeleton rows={3} label={t('collection.loading')} />{/if}
  {#if rows && rows.length === 0}<Empty icon="inbox" text={t('collection.empty')} />{/if}

  {#each shown as row (row.id)}
    {@const find = collectionSearchCall(instance.id, row, library)}
    <section class="collection">
      <h3>
        <button class="mark" aria-pressed={row.monitored} aria-label={t(row.monitored ? 'detail.unmonitorOf' : 'detail.monitorOf', { name: row.title })} disabled={busy} onclick={() => toggle(row)}><Icon name="bookmark" size={24} /></button>
        <span>{row.title}</span>
        <button class="mark" title={t('common.edit')} aria-label={t('collection.editOf', { title: row.title })} disabled={busy} onclick={() => edit(row)}><Icon name="edit" size={16} /></button>
        <button class="mark" title={t('collection.searchHint')} aria-label={t('detail.searchOf', { name: row.title })} disabled={busy || !find} onclick={() => searchFor(row)}><Icon name="search" size={16} /></button>
      </h3>
      <p class="chips">
        <span class="chip"><Icon name="film" size={14} />{row.missing > 0 ? t('collection.missing', { count: row.missing }) : t('collection.owned', { n: row.owned, count: row.total })}</span>
        <span class="chip"><Icon name="user" size={14} />{profiles.find((p) => p.id === row.qualityProfileId)?.name ?? ''}</span>
        <span class="chip"><Icon name="file" size={14} />{row.rootFolderPath}</span>
      </p>
      {#if row.overview}<p class="overview">{row.overview}</p>{/if}
      <ul class="movies">
        {#each row.movies as m, n (n)}
          {@const id = m.isExisting ? ids.get(m.tmdbId) : undefined}
          {@const label = `${m.title}${m.year ? ` (${m.year})` : ''}`}
          <li>
            {#if id}
              <a href={detailHref(instance.id, id)} title={label} aria-label={label}><Poster src={posterOf(m, id)} title={m.title} caption /></a>
              <span class="state" class:ok={states.get(m.tmdbId)?.hasFile}>{t(states.get(m.tmdbId)?.hasFile ? 'calendar.status.downloaded' : 'calendar.status.missing')}</span>
            {:else}
              <button class="absent" disabled={busy || m.isExisting} title={label} aria-label="{t('add.add')}: {label}" onclick={() => add(m)}><Poster src={posterOf(m)} title={m.title} caption /></button>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>

<AddDialog bind:open={addOpen} {instance} result={picked} />

<ConfirmDialog bind:open={editOpen} title={t('collection.editOf', { title: editing?.title ?? '' })} label={t('files.save')} onconfirm={save}>
  <label class="check"><input type="checkbox" bind:checked={draft.monitored} />{t('wanted.monitored')}</label>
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
  <label class="field">
    <span>{t('lib.col.minAvailability')}</span>
    <select class="input" bind:value={draft.minimumAvailability}>
      {#each availabilities as a (a)}<option value={a}>{stateText(a)}</option>{/each}
    </select>
  </label>
  <label class="check"><input type="checkbox" bind:checked={draft.searchOnAdd} />{t('collection.searchOnAdd')}</label>
</ConfirmDialog>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s5);
  }

  .collection {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }

  h3 {
    display: flex;
    align-items: center;
    gap: var(--s1);
    margin: 0;
    font-size: var(--fs-xxl);
    font-weight: 300;
    overflow-wrap: anywhere;
  }

  .mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: var(--tap);
    min-height: var(--tap);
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

  .mark[aria-pressed='true'] :global(svg) {
    fill: currentColor;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin: 0;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    padding: 2px var(--s2);
    border-radius: var(--radius);
    background: var(--hover);
  }

  .overview {
    display: -webkit-box;
    margin: 0;
    overflow: hidden;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .movies {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s3);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .movies li {
    width: 124px;
  }

  .movies a,
  .absent {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .absent :global(img) {
    opacity: 0.45;
  }

  .absent:hover :global(img) {
    opacity: 1;
  }

  .state {
    display: block;
    background: var(--err);
    color: var(--on-acc);
    font-size: var(--fs-s);
    text-align: center;
  }

  .state.ok {
    background: var(--ok);
  }
</style>
