<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import Backdrop from '../components/Backdrop.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { size } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import {
    awaitCommand,
    commandStatusUrl,
    coverUrl,
    day,
    deleteCall,
    deleteDefaults,
    detailUrls,
    editCall,
    editDefaults,
    editForm,
    episodeStatus,
    groupSeasons,
    historyRows,
    historyUrl,
    monitorEpisodes,
    monitorItem,
    monitorSeason,
    pathChanged,
    refreshCommand,
    searchCommand,
    seasonLabel,
    type DetailItem,
    type EditForm,
    type Episode,
    type HistoryRecord,
    type Target,
  } from '../lib/detail.ts';
  import type { Instance } from '../lib/instances.ts';
  import { deleteFileCall, fileRows, filesUrl, renameCall, renameRows, renameUrl, type FileRecord, type FileRow, type RenameRecord, type RenameRow } from '../lib/files.ts';
  import { grabCall, releaseRows, releasesUrl, sortReleases, type ReleaseRecord, type ReleaseRow, type ReleaseSort, type ReleaseTarget } from '../lib/releases.ts';
  import { availabilities, seriesTypes } from '../lib/add.ts';
  import { libraryUrls, type Named, type Tag } from '../lib/library.ts';
  import { hrefFor } from '../lib/router.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { ArrType } from '../lib/wanted.ts';
  import type { Call } from '../lib/activity.ts';

  let { instance, id }: { instance: Instance; id: number } = $props();
  let type = $derived(instance.type as ArrType);
  let item = $state<DetailItem | null>(null);
  let episodes = $state<Episode[]>([]);
  let profiles = $state<Named[]>([]);
  let tags = $state<Tag[]>([]);
  let error = $state('');
  let actionError = $state('');
  let busy = $state(false);
  let open = $state<number[]>([]);
  const leave = new AbortController();
  let deleting = $state(false);
  let deleteFiles = $state(deleteDefaults().deleteFiles);
  let exclusion = $state(deleteDefaults().exclusion);
  let editing = $state(false);
  let form = $state<EditForm>(editForm('sonarr', { id: 0, title: '', year: 0, status: '', monitored: true, path: '', qualityProfileId: 0, tags: [] }));
  let moveFiles = $state(editDefaults().moveFiles);
  let historyRecords = $state<HistoryRecord[] | null>(null);
  let history = $derived(historyRecords && historyRows(historyRecords, episodes));
  let historyError = $state('');
  let historyOpen = $state(false);
  let files = $state<FileRow[] | null>(null);
  let filesError = $state('');
  let filesOpen = $state(false);
  let fileToDelete = $state<FileRow | null>(null);
  let fileDeleting = $state(false);
  let renames = $state<RenameRow[]>([]);
  let renaming = $state(false);
  let searchLabel = $state('');
  let releases = $state<ReleaseRow[] | null>(null);
  let searching = $state(false);
  let releaseError = $state('');
  let releaseSort = $state<ReleaseSort>('score');
  let releaseDir = $state<'asc' | 'desc'>('desc');
  let grabbing = $state<ReleaseRow | null>(null);
  let grabConfirm = $state(false);
  let searchStop: AbortController | null = null;
  let searchTarget = $state<ReleaseTarget | null>(null);
  let grabBusy = $state(false);
  let panel = $state<HTMLElement>();
  const searchLimit = 120;
  const sortKeys: { key: ReleaseSort; label: string }[] = [
    { key: 'title', label: 'Title' },
    { key: 'indexer', label: 'Indexer' },
    { key: 'quality', label: 'Quality' },
    { key: 'language', label: 'Language' },
    { key: 'size', label: 'Size' },
    { key: 'age', label: 'Age' },
    { key: 'peers', label: 'Peers' },
    { key: 'score', label: 'Score' },
  ];

  let sortedReleases = $derived(releases ? sortReleases(releases, releaseSort, releaseDir) : []);

  let groups = $derived(item?.seasons ? groupSeasons(item.seasons, episodes) : []);
  let profile = $derived(profiles.find((p) => p.id === item?.qualityProfileId)?.name ?? '');
  let tagNames = $derived((item?.tags ?? []).map((t) => tags.find((x) => x.id === t)?.label ?? String(t)).join(', '));
  let total = $derived(item?.statistics?.sizeOnDisk ?? item?.sizeOnDisk ?? 0);
  const now = new Date();
  let back = $derived(hrefFor({ page: 'app', id: instance.id, area: 'library' }));

  onDestroy(() => {
    leave.abort();
    searchStop?.abort();
  });

  async function load() {
    const urls = detailUrls(type, instance.id, id);
    const lists = libraryUrls(type, instance.id);
    try {
      const [fresh, eps, p, t] = await Promise.all([
        request<DetailItem>('GET', urls.item),
        urls.episodes ? request<Episode[]>('GET', urls.episodes) : Promise.resolve([]),
        request<Named[]>('GET', lists.profiles),
        request<Tag[]>('GET', lists.tags),
      ]);
      if (leave.signal.aborted) return;
      const first = !item;
      item = fresh;
      episodes = eps;
      profiles = p;
      tags = t;
      error = '';
      if (files || filesOpen) void loadFiles();
      if (first && fresh.seasons?.length) open = [Math.max(...fresh.seasons.map((s) => s.seasonNumber))];
    } catch (e) {
      error = messageOf(e);
    }
  }

  $effect(() => {
    void load();
  });

  async function change(call: Call) {
    busy = true;
    try {
      await request(call.method, call.path, call.body);
      actionError = '';
      await load();
    } catch (e) {
      actionError = `The change could not be saved: ${messageOf(e)}`;
    } finally {
      busy = false;
    }
  }

  async function run(call: Call, label: string) {
    actionError = '';
    busy = true;
    let started: { id: number };
    try {
      started = await request<{ id: number }>(call.method, call.path, call.body);
    } catch (e) {
      actionError = `${label} could not be started: ${messageOf(e)}`;
      busy = false;
      return;
    }
    toast(`${label} started`);
    const end = await awaitCommand(() => request('GET', commandStatusUrl(instance.id, started.id)), 1500, 80, leave.signal);
    busy = false;
    if (end.state === 'stopped') return;
    if (end.state === 'completed') {
      toast(`${label} finished`);
      await load();
    } else if (end.state === 'failed') {
      actionError = `${label} failed: ${end.message}`;
    } else {
      toast(`${label} is still running, see Activity`);
    }
  }

  const search = (target: Target, label: string) => run(searchCommand(type, instance.id, id, target), label);

  function askDelete() {
    ({ deleteFiles, exclusion } = deleteDefaults());
    deleting = true;
  }

  async function remove() {
    const call = deleteCall(type, instance.id, id, deleteFiles, exclusion);
    await request(call.method, call.path);
    toast(`${item!.title} was deleted`);
    location.hash = back;
  }

  function askEdit() {
    form = editForm(type, item!);
    ({ moveFiles } = editDefaults());
    editing = true;
  }

  async function save() {
    const call = editCall(type, instance.id, item!, form, pathChanged(item!, form) && moveFiles);
    await request(call.method, call.path, call.body);
    toast(`${item!.title} was saved`);
    await load();
    if (history) await loadHistory();
  }

  function toggleTag(tag: number) {
    form.tags = form.tags.includes(tag) ? form.tags.filter((t) => t !== tag) : [...form.tags, tag];
  }

  async function loadHistory() {
    try {
      const rows = await request<HistoryRecord[]>('GET', historyUrl(type, instance.id, id));
      if (leave.signal.aborted) return;
      historyRecords = rows;
      historyError = '';
    } catch (e) {
      historyError = messageOf(e);
    }
  }

  function toggleHistory() {
    historyOpen = !historyOpen;
    if (historyOpen && !history) void loadHistory();
  }

  async function loadFiles() {
    try {
      const rows = fileRows(await request<FileRecord[]>('GET', filesUrl(type, instance.id, id)));
      if (leave.signal.aborted) return;
      files = rows;
      filesError = '';
    } catch (e) {
      filesError = messageOf(e);
    }
  }

  function toggleFiles() {
    filesOpen = !filesOpen;
    if (filesOpen && !files) void loadFiles();
  }

  function askDeleteFile(f: FileRow) {
    fileToDelete = f;
    fileDeleting = true;
  }

  async function removeFile() {
    const call = deleteFileCall(type, instance.id, fileToDelete!.id);
    try {
      await request(call.method, call.path);
    } catch (e) {
      await load();
      throw e;
    }
    toast(`${fileToDelete!.name} was deleted`);
    await load();
  }

  async function askRename() {
    actionError = '';
    try {
      renames = renameRows(type, await request<RenameRecord[]>('GET', renameUrl(type, instance.id, id)));
    } catch (e) {
      actionError = `The rename preview could not be loaded: ${messageOf(e)}`;
      return;
    }
    if (renames.length) renaming = true;
    else toast('All files already have the right names');
  }

  async function rename() {
    const call = renameCall(type, instance.id, id, renames.map((r) => r.fileId));
    const started = await request<{ id: number }>(call.method, call.path, call.body);
    const end = await awaitCommand(() => request('GET', commandStatusUrl(instance.id, started.id)), 1000, 60, leave.signal);
    if (end.state === 'stopped') return;
    if (end.state === 'failed') throw new Error(`Rename failed: ${end.message}`);
    toast(end.state === 'completed' ? 'Files were renamed' : 'Rename is still running, see Activity');
    await load();
  }

  async function interactive(target: ReleaseTarget, label: string) {
    searchStop?.abort();
    const stop = new AbortController();
    searchStop = stop;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      stop.abort();
    }, searchLimit * 1000);
    searchLabel = label;
    searchTarget = target;
    releases = null;
    releaseError = '';
    searching = true;
    void tick().then(() => panel?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    try {
      const rows = releaseRows(await request<ReleaseRecord[]>('GET', releasesUrl(instance.id, target), undefined, stop.signal));
      if (searchStop === stop) releases = rows;
    } catch (e) {
      if (searchStop !== stop) return;
      if (!stop.signal.aborted) releaseError = messageOf(e);
      else if (timedOut) releaseError = `The indexers did not answer within ${searchLimit} seconds`;
      else closeSearch();
    } finally {
      clearTimeout(timer);
      if (searchStop === stop) searching = false;
    }
  }

  function sortBy(key: ReleaseSort) {
    if (releaseSort === key) releaseDir = releaseDir === 'asc' ? 'desc' : 'asc';
    else {
      releaseSort = key;
      releaseDir = 'asc';
    }
  }

  function closeSearch() {
    searchStop?.abort();
    searchStop = null;
    searchLabel = '';
    releases = null;
    releaseError = '';
    searching = false;
  }

  async function grab(row: ReleaseRow) {
    const call = grabCall(instance.id, row, searchTarget!);
    await request(call.method, call.path, call.body);
    toast(`${row.title} was sent to the download client`, true);
  }

  async function grabNow(row: ReleaseRow) {
    actionError = '';
    grabBusy = true;
    try {
      await grab(row);
    } catch (e) {
      actionError = `The release could not be downloaded: ${messageOf(e)}`;
    } finally {
      grabBusy = false;
    }
  }

  function askGrab(row: ReleaseRow) {
    if (!row.rejected) return void grabNow(row);
    grabbing = row;
    grabConfirm = true;
  }

  function toggle(n: number) {
    open = open.includes(n) ? open.filter((x) => x !== n) : [...open, n];
  }
</script>

<div class="page">
  <a class="back" href={back}>← Library</a>

  {#if error}
    <Notice>The details could not be loaded: {error}</Notice>
  {:else if !item}
    <Skeleton rows={3} label="Loading…" />
  {/if}
  {#if actionError}
    <Notice>{actionError}</Notice>
  {/if}

  {#if item}
    <Backdrop src={coverUrl(instance.id, id, 'fanart-1280.jpg')} height="clamp(240px, 36vw, 380px)">
      <div class="head">
        <Poster src={coverUrl(instance.id, id, 'poster-500.jpg')} title={item.title} width="clamp(80px, 14vw, 130px)" />
        <div class="titles">
          <h2>{item.title} <span class="dim">{item.year || ''}</span></h2>
          <span class="chips">
            <span class="badge">{item.status}</span>
            {#if item.network || item.studio}<span class="badge">{item.network ?? item.studio}</span>{/if}
            {#if !item.monitored}<span class="badge">not monitored</span>{/if}
          </span>
        </div>
      </div>
    </Backdrop>

    <div class="buttons">
      <button class="btn small" disabled={busy} onclick={() => run(refreshCommand(type, instance.id, id), 'Refresh & scan')}><Icon name="refresh" size={16} />Refresh &amp; scan</button>
      <button class="btn small primary" disabled={busy} onclick={() => search(type === 'sonarr' ? { kind: 'series' } : { kind: 'movie' }, 'Search')}><Icon name="search" size={16} />Search</button>
      {#if type === 'radarr'}
        <button class="btn small" disabled={busy} onclick={() => interactive({ kind: 'movie', id }, 'Interactive search')}><Icon name="search" size={16} />Interactive search</button>
      {/if}
      <button class="btn small" aria-pressed={item.monitored} disabled={busy} onclick={() => change(monitorItem(type, instance.id, item!, !item!.monitored))}>
        <Icon name={item.monitored ? 'check' : 'close'} size={16} />{item.monitored ? 'Monitored' : 'Not monitored'}
      </button>
      <button class="btn small" disabled={busy} onclick={askEdit}><Icon name="edit" size={16} />Edit</button>
      <button class="btn small danger" disabled={busy} onclick={askDelete}><Icon name="trash" size={16} />Delete</button>
    </div>

    {#if searchLabel}
      <section class="releases" aria-label={searchLabel} bind:this={panel}>
        <div class="season-head">
          <strong>{searchLabel}</strong>
          <button class="btn small" onclick={closeSearch}>{searching ? 'Cancel' : 'Close'}</button>
        </div>
        {#if searching}
          <Skeleton rows={2} label="Asking the indexers, this can take up to {searchLimit} seconds…" />
        {:else if releaseError}
          <Notice>The search failed: {releaseError}</Notice>
        {:else if releases}
          {#if releases.length === 0}
            <p class="dim pad">No releases found</p>
          {:else}
            <div class="sortbar">
              <select class="input" aria-label="Sort by" bind:value={releaseSort}>
                {#each sortKeys as k (k.key)}<option value={k.key}>Sort: {k.label}</option>{/each}
              </select>
              <button class="btn small" aria-label={releaseDir === 'asc' ? 'Ascending' : 'Descending'} onclick={() => (releaseDir = releaseDir === 'asc' ? 'desc' : 'asc')}>
                <Icon name="chevron" size={16} />{releaseDir === 'asc' ? 'Asc' : 'Desc'}
              </button>
            </div>
            <table class="list">
              <thead>
                <tr>
                  {#each sortKeys as k (k.key)}
                    <th aria-sort={releaseSort === k.key ? (releaseDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                      <button class="btn ghost small" onclick={() => sortBy(k.key)}>{k.label}</button>
                    </th>
                  {/each}
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {#each sortedReleases as r (r.guid)}
                  <tr>
                    <td data-label="Title">
                      <div class="titlebox">
                        {r.title}
                        {#each r.rejections as why (why)}<span class="why">{why}</span>{/each}
                      </div>
                    </td>
                    <td data-label="Indexer">{r.indexer}</td>
                    <td data-label="Quality"><span class="badge">{r.quality}</span></td>
                    <td data-label="Language">{r.language}</td>
                    <td data-label="Size">{size(r.size)}</td>
                    <td data-label="Age">{r.age}</td>
                    <td data-label="Peers">{r.seeders === null ? '–' : `${r.seeders} / ${r.leechers ?? 0}`}</td>
                    <td data-label="Score">{r.score}</td>
                    <td class="end"><button class="btn small" class:danger={r.rejected} disabled={grabBusy} aria-label="Download {r.title}" onclick={() => askGrab(r)}>{r.rejected ? 'Download…' : 'Download'}</button></td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {/if}
        {/if}
      </section>
    {/if}

    <dl class="facts">
      <dt>Path</dt><dd>{item.path}</dd>
      <dt>Profile</dt><dd>{profile}</dd>
      <dt>Size</dt><dd>{total ? size(total) : '–'}</dd>
      {#if tagNames}<dt>Tags</dt><dd>{tagNames}</dd>{/if}
      {#if type === 'radarr'}
        <dt>File</dt>
        <dd>{item.hasFile && item.movieFile ? `${item.movieFile.quality?.quality?.name ?? 'File'} · ${size(item.movieFile.size ?? 0)} · ${item.movieFile.relativePath ?? ''}` : 'No file'}</dd>
      {/if}
    </dl>
    {#if item.overview}<p class="overview">{item.overview}</p>{/if}

    {#each groups as g (g.number)}
      <section class="season">
        <div class="season-head">
          <button class="btn ghost toggle" aria-expanded={open.includes(g.number)} onclick={() => toggle(g.number)}>
            <Icon name="chevron" size={16} />{seasonLabel(g.number)} <span class="dim">{g.summary}</span>
          </button>
          <span class="buttons">
            <button class="btn small" aria-pressed={g.monitored} disabled={busy} aria-label="{g.monitored ? 'Unmonitor' : 'Monitor'} {seasonLabel(g.number)}" onclick={() => change(monitorSeason(instance.id, { ...item!, seasons: item!.seasons ?? [] }, g.number, !g.monitored))}>
              <Icon name={g.monitored ? 'check' : 'close'} size={16} />{g.monitored ? 'Monitored' : 'Not monitored'}
            </button>
            <button class="btn small" disabled={busy} aria-label="Search {seasonLabel(g.number)}" onclick={() => search({ kind: 'season', season: g.number }, `Search of ${seasonLabel(g.number)}`)}><Icon name="search" size={16} />Search</button>
            <button class="btn small" disabled={busy} aria-label="Interactive search {seasonLabel(g.number)}" onclick={() => interactive({ kind: 'season', seriesId: id, season: g.number }, `Interactive search of ${seasonLabel(g.number)}`)}><Icon name="search" size={16} />Interactive</button>
          </span>
        </div>
        {#if open.includes(g.number)}
          <div class="episodes">
            {#each g.episodes as e (e.id)}
              <div class="episode">
                <button class="btn small ghost" aria-pressed={e.monitored} disabled={busy} aria-label="{e.monitored ? 'Unmonitor' : 'Monitor'} episode {e.episodeNumber}" onclick={() => change(monitorEpisodes(instance.id, [e.id], !e.monitored))}>
                  <Icon name={e.monitored ? 'check' : 'close'} size={16} />
                </button>
                <span class="num dim">{e.episodeNumber}</span>
                <span class="etitle">{e.title}</span>
                <span class="dim date">{day(e.airDateUtc)}</span>
                <span class="badge" class:err={episodeStatus(e, now) === 'Missing'}>{episodeStatus(e, now)}</span>
                <button class="btn small ghost" disabled={busy} aria-label="Search episode {e.episodeNumber}" onclick={() => search({ kind: 'episode', id: e.id }, `Search of episode ${e.episodeNumber}`)}><Icon name="search" size={16} /></button>
                <button class="btn small ghost" disabled={busy} aria-label="Interactive search episode {e.episodeNumber}" onclick={() => interactive({ kind: 'episode', id: e.id }, `Interactive search of ${seasonLabel(g.number)} episode ${e.episodeNumber}`)}>Interactive</button>
              </div>
            {:else}
              <p class="dim">No episodes</p>
            {/each}
          </div>
        {/if}
      </section>
    {/each}

    <section class="season">
      <div class="season-head">
        <button class="btn ghost toggle" aria-expanded={filesOpen} onclick={toggleFiles}><Icon name="chevron" size={16} />Files</button>
        {#if filesOpen}
          <button class="btn small" disabled={busy} onclick={askRename}><Icon name="edit" size={16} />Rename…</button>
        {/if}
      </div>
      {#if filesOpen}
        <div class="episodes">
          {#if filesError}
            <Notice>The files could not be loaded: {filesError}</Notice>
          {:else if !files}
            <Skeleton rows={2} label="Loading…" />
          {:else}
            {#each files as f (f.id)}
              <div class="episode file">
                <span class="etitle">{f.name}</span>
                <span class="badge">{f.quality}</span>
                {#if f.language}<span class="dim date">{f.language}</span>{/if}
                <span class="dim date">{size(f.size)}</span>
                <button class="btn small ghost danger" disabled={busy} aria-label="Delete {f.name}" onclick={() => askDeleteFile(f)}><Icon name="trash" size={16} /></button>
              </div>
            {:else}
              <p class="dim pad">No files</p>
            {/each}
          {/if}
        </div>
      {/if}
    </section>

    <section class="season">
      <div class="season-head">
        <button class="btn ghost toggle" aria-expanded={historyOpen} onclick={toggleHistory}><Icon name="chevron" size={16} />History</button>
      </div>
      {#if historyOpen}
        <div class="episodes">
          {#if historyError}
            <Notice>The history could not be loaded: {historyError}</Notice>
          {:else if !history}
            <Skeleton rows={2} label="Loading…" />
          {:else}
            {#each history as h (h.id)}
              <div class="episode">
                <span class="badge" class:err={h.event === 'Failed'}>{h.event}</span>
                <span class="etitle">{h.title}{#if h.detail} <span class="dim">{h.detail}</span>{/if}</span>
                <span class="dim date">{day(h.date)}</span>
              </div>
            {:else}
              <p class="dim pad">No history</p>
            {/each}
          {/if}
        </div>
      {/if}
    </section>
  {/if}
</div>

<ConfirmDialog bind:open={grabConfirm} title="Download a rejected release?" label="Download anyway" danger onconfirm={() => grab(grabbing!)}>
  <p class="long"><strong>{grabbing?.title ?? ''}</strong></p>
  <p>{instance.name || instance.id} rejected this release:</p>
  <ul class="renames">
    {#each grabbing?.rejections ?? [] as why (why)}<li>{why}</li>{/each}
  </ul>
</ConfirmDialog>

<ConfirmDialog bind:open={fileDeleting} title="Delete this file?" label="Delete file" danger onconfirm={removeFile}>
  <p class="long"><strong>{fileToDelete?.name ?? ''}</strong></p>
  <p class="path">{fileToDelete?.path ?? ''}{fileToDelete ? ` (${size(fileToDelete.size)})` : ''}</p>
  <p>The file will be deleted from the disk and cannot be restored. {item?.title ?? ''} stays in {instance.name || instance.id}.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={renaming} title="Rename {renames.length} file{renames.length === 1 ? '' : 's'}?" label="Rename" onconfirm={rename}>
  <ul class="renames">
    {#each renames as r (r.fileId)}
      <li><span class="dim">{r.before}</span> → <strong>{r.after}</strong></li>
    {/each}
  </ul>
</ConfirmDialog>

<ConfirmDialog bind:open={editing} title="Edit {item?.title ?? ''}" label="Save" onconfirm={save}>
  <label class="check"><input type="checkbox" bind:checked={form.monitored} />Monitored</label>
  <label class="field">
    <span>Quality profile</span>
    <select class="input" bind:value={form.profile}>
      {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
    </select>
  </label>
  <label class="field">
    <span>Path</span>
    <input class="input" bind:value={form.path} />
  </label>
  {#if item && pathChanged(item, form)}
    <label class="check"><input type="checkbox" bind:checked={moveFiles} />Move files to the new path</label>
  {/if}
  {#if type === 'sonarr'}
    <label class="field">
      <span>Series type</span>
      <select class="input" bind:value={form.seriesType}>
        {#each seriesTypes as s (s)}<option value={s}>{s}</option>{/each}
      </select>
    </label>
    <label class="check"><input type="checkbox" bind:checked={form.seasonFolder} />Season folders</label>
  {:else}
    <label class="field">
      <span>Minimum availability</span>
      <select class="input" bind:value={form.availability}>
        {#each availabilities as a (a)}<option value={a}>{a}</option>{/each}
      </select>
    </label>
  {/if}
  {#if tags.length}
    <div class="field" role="group" aria-label="Tags">
      <span>Tags</span>
      {#each tags as t (t.id)}
        <label class="check"><input type="checkbox" checked={form.tags.includes(t.id)} onchange={() => toggleTag(t.id)} />{t.label}</label>
      {/each}
    </div>
  {/if}
</ConfirmDialog>

<ConfirmDialog bind:open={deleting} title="Delete {item?.title ?? ''}?" label={deleteFiles ? 'Delete with files' : 'Delete'} danger onconfirm={remove}>
  <p>
    {item?.title ?? ''} will be removed from {instance.name || instance.id}.
    {#if deleteFiles}
      <strong>Its files in {item?.path ?? ''}{total ? ` (${size(total)})` : ''} will be deleted from the disk and cannot be restored.</strong>
    {:else}
      Its files stay on the disk.
    {/if}
  </p>
  <label class="check"><input type="checkbox" bind:checked={deleteFiles} />Delete files</label>
  <label class="check"><input type="checkbox" bind:checked={exclusion} />Add import list exclusion</label>
</ConfirmDialog>

<style>
  .long {
    overflow-wrap: anywhere;
  }

  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    max-width: 1100px;
  }

  .back {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
  }

  .head {
    display: flex;
    align-items: flex-end;
    gap: var(--s4);
  }

  .titles {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    min-width: 0;
  }

  .titles h2 {
    margin: 0;
    font-size: var(--fs-xxl);
    overflow-wrap: anywhere;
  }

  .titles .dim,
  .titles .badge {
    color: var(--txt);
  }

  .titles .badge {
    background: var(--shade);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .path {
    overflow-wrap: anywhere;
    color: var(--dim);
  }

  .renames {
    margin: 0 0 var(--s3);
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    overflow-wrap: anywhere;
  }

  .releases {
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    box-shadow: var(--lg-edge);
    background-image: var(--lg-shine);
    padding: var(--s2) var(--s3) var(--s3);
  }

  .sortbar {
    display: none;
    gap: var(--s2);
    margin-bottom: var(--s2);
  }

  .titlebox {
    overflow-wrap: anywhere;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .why {
    display: block;
    color: var(--err);
    font-size: var(--fs-s);
  }

  @media (max-width: 768px) {
    .sortbar {
      display: flex;
    }
  }

  .pad {
    padding: var(--s2) var(--s3);
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    padding: var(--s2);
    border: 1px solid var(--line2);
    border-radius: var(--radius-lg);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
    background-image: var(--lg-shine);
  }

  .facts,
  .overview {
    padding: var(--s3) var(--s4);
    border: 1px solid var(--line2);
    border-radius: var(--radius-lg);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
    background-image: var(--lg-shine);
  }

  .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s1) var(--s4);
    margin: 0;
  }

  .facts dt {
    color: var(--dim);
  }

  .facts dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .overview {
    margin: 0;
  }

  .season {
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    box-shadow: var(--lg-edge);
    background-image: var(--lg-shine);
  }

  .season-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    padding: var(--s1) var(--s3);
  }

  .toggle {
    gap: var(--s2);
  }

  .toggle[aria-expanded='true'] :global(svg) {
    transform: rotate(180deg);
  }

  .episodes {
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--line2);
  }

  .episode {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s1) var(--s3);
    border-bottom: 1px solid var(--line2);
  }

  .episode:last-child {
    border-bottom: 0;
  }

  .num {
    flex: none;
    min-width: 2ch;
    text-align: right;
  }

  .etitle {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .date {
    flex: none;
    font-size: var(--fs-s);
  }

  @media (max-width: 768px) {
    .episode {
      flex-wrap: wrap;
    }

    .etitle {
      flex-basis: calc(100% - 140px);
    }
  }
</style>
