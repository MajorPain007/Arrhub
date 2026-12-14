<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import AddDialog from '../components/AddDialog.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Empty from '../components/Empty.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { send } from '../lib/activity.ts';
  import { stateText } from '../lib/facts.ts';
  import { addUrls, availabilities, lookupResults, type Folder, type Result } from '../lib/add.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { collectionEditCall, collectionRows, collectionSearchCall, collectionsUrl, libraryByTmdb, type CollectionMovie, type CollectionRow } from '../lib/collections.ts';
  import type { Instance } from '../lib/instances.ts';
  import type { Named } from '../lib/library.ts';
  import { segmentsOf } from '../lib/menu.ts';
  import { detailHref, parseHash } from '../lib/router.ts';
  import { toast } from '../lib/toast.svelte.ts';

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
  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));

  async function load() {
    try {
      const [raw, movies] = await Promise.all([request<Record<string, unknown>[]>('GET', collectionsUrl(instance.id)), request<Movie[]>('GET', `/api/i/${encodeURIComponent(instance.id)}/api/v3/movie`)]);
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
      [profiles, folders] = await Promise.all([request<Named[]>('GET', urls.profiles), request<Folder[]>('GET', urls.rootFolders)]);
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

  function add(m: CollectionMovie) {
    picked = lookupResults('radarr', [m.raw], instance.id)[0] ?? null;
    addOpen = picked !== null;
  }
</script>

<Toolbar label={t('menu.library')} {segments} />

<div class="page">
  {#if error}<Notice>{t('collection.failed', { error })}</Notice>{/if}
  {#if rows === null && !error}<Skeleton rows={3} label={t('collection.loading')} />{/if}
  {#if rows && rows.length === 0}<Empty icon="inbox" text={t('collection.empty')} />{/if}

  {#each rows ?? [] as row (row.id)}
    {@const find = collectionSearchCall(instance.id, row, library)}
    <section class="card scrim">
      <header>
        <div class="head">
          <h3>{row.title}</h3>
          <p class="dim">{t('collection.owned', { n: row.owned, count: row.total })}{#if row.missing > 0}{' · '}{t('collection.missing', { count: row.missing })}{/if}</p>
        </div>
        <div class="buttons">
          <button class="btn small" aria-pressed={row.monitored} disabled={busy} onclick={() => toggle(row)}><Icon name="bookmark" size={16} />{row.monitored ? t('wanted.monitored') : t('calendar.status.unmonitored')}</button>
          <button class="btn small" disabled={busy || !find} title={t('collection.searchHint')} onclick={() => searchFor(row)}><Icon name="search" size={16} />{t('add.search')}</button>
          <button class="btn small" disabled={busy} onclick={() => edit(row)}><Icon name="edit" size={16} />{t('common.edit')}</button>
        </div>
      </header>
      {#if row.overview}<p class="dim overview">{row.overview}</p>{/if}
      <ul class="movies">
        {#each row.movies as m (m.tmdbId)}
          {@const id = m.isExisting ? ids.get(m.tmdbId) : undefined}
          <li>
            <span>{#if id}<a class="link" href={detailHref(instance.id, id)}>{m.title}</a>{:else}{m.title}{/if} <span class="dim">{m.year || ''}</span></span>
            {#if m.isExisting}
              <span class="badge ok">{t('add.inLibrary')}</span>
            {:else}
              <button class="btn small primary" disabled={busy} onclick={() => add(m)}><Icon name="plus" size={16} />{t('add.add')}</button>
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
    gap: var(--s3);
    max-width: 900px;
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    padding: var(--s3);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    box-shadow: var(--lg-edge);
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
  }

  .head {
    min-width: 0;
  }

  h3,
  p {
    margin: 0;
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .overview {
    display: -webkit-box;
    overflow: hidden;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .movies {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .movies li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
  }
</style>
