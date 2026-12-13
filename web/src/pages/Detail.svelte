<script lang="ts">
  import { onDestroy } from 'svelte';
  import EpisodeDialog from '../components/EpisodeDialog.svelte';
  import Backdrop from '../components/Backdrop.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import ScoreCell from '../components/ScoreCell.svelte';
  import FilesDialog from '../components/FilesDialog.svelte';
  import HistoryDialog from '../components/HistoryDialog.svelte';
  import Icon from '../components/Icon.svelte';
  import Menu from '../components/Menu.svelte';
  import MonitoringDialog from '../components/MonitoringDialog.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import RenameDialog from '../components/RenameDialog.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { dateText, sizeText } from '../lib/format.ts';
  import { downloadLabel, downloadsOf, linksOf, movieDownload, movieRatings, runtimeText, seriesRating, yearSpan } from '../lib/facts.ts';
  import { episodeCell, episodeColumns, episodeColumnsKey, storedEpisodeColumns, toggleEpisodeColumn } from '../lib/epcolumns.ts';
  import { read, write } from '../lib/pick.ts';
  import { live, watchQueue } from '../lib/queue.svelte.ts';
  import { messageOf, request } from '../lib/api.ts';
  import {
    awaitCommand,
    commandStatusUrl,
    coverUrl,
    coverVersions,
    creditRows,
    creditsUrl,
    extraFilesUrl,
    extraRows,
    movieFileRow,
    type MovieFileRecord,
    heroUrl,
    deleteCall,
    deleteDefaults,
    detailActions,
    detailUrls,
    editCall,
    editDefaults,
    editForm,
    episodeMarker,
    episodeState,
    groupSeasons,
    monitorEpisodes,
    monitorItem,
    monitorSeason,
    neighbours,
    pathChanged,
    markRange,
    refreshCommand,
    searchCommand,
    seasonLabel,
    type DetailItem,
    type EditForm,
    type Episode,
    type Target,
  } from '../lib/detail.ts';
  import type { Instance } from '../lib/instances.ts';
  import { formatRows, scoresOf, type ReleaseTarget } from '../lib/releases.ts';
  import { startSearch } from '../lib/searches.svelte.ts';
  import { availabilities, seriesTypes } from '../lib/add.ts';
  import { fanartUrl, libraryOrder, libraryUrls, type Named, type Tag } from '../lib/library.ts';
  import { when } from '../lib/tokens.ts';
  import { episodeCode } from '../lib/wanted.ts';
  import { hrefFor } from '../lib/router.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { ArrType } from '../lib/wanted.ts';
  import type { Call } from '../lib/activity.ts';
  import { deleteFileCall, filesUrl } from '../lib/files.ts';

  let { instance, id, episode }: { instance: Instance; id: number; episode?: number } = $props();
  let type = $derived(instance.type as ArrType);
  let item = $state<DetailItem | null>(null);
  let versions = $derived(coverVersions(item?.images));
  let episodes = $state<Episode[]>([]);
  let profiles = $state<(Named & { formatItems?: { format: number; score: number }[] })[]>([]);
  let tags = $state<Tag[]>([]);
  let error = $state('');
  let actionError = $state('');
  let busy = $state(false);
  let open = $state<number[]>([]);
  let columns = $state(storedEpisodeColumns(read(episodeColumnsKey)));
  let marked = 0;

  function setColumns(next: string[]) {
    columns = next;
    write(episodeColumnsKey, next);
  }

  function markEpisode(e: Episode, ids: number[], shift: boolean) {
    const m = markRange(e, ids, marked, shift);
    marked = e.id;
    return change(monitorEpisodes(instance.id, m.ids, m.monitored));
  }
  const leave = new AbortController();
  let deleting = $state(false);
  let deleteFiles = $state(deleteDefaults().deleteFiles);
  let exclusion = $state(deleteDefaults().exclusion);
  let editing = $state(false);
  let form = $state<EditForm>(editForm('sonarr', { id: 0, title: '', year: 0, status: '', monitored: true, path: '', qualityProfileId: 0, tags: [] }));
  let moveFiles = $state(editDefaults().moveFiles);
  let renaming = $state(false);
  let showFiles = $state(false);
  let showHistory = $state(false);
  let monitoring = $state(false);
  let scope = $state<number | undefined>(undefined);
  let order = $state<number[]>([]);
  let shown = $state<number | null>(null);
  let showEpisode = $state(false);
  let movieFiles = $state<MovieFileRecord[]>([]);
  let extras = $state<{ id: number; type?: string; relativePath?: string }[]>([]);
  let credits = $state<Parameters<typeof creditRows>[0]>([]);
  let fileEdit = $state<number | undefined>(undefined);
  let doomed = $state<number | null>(null);
  let deletingFile = $state(false);

  let downloads = $derived(type === 'sonarr' ? downloadsOf(live.queue?.items ?? [], instance.id, id) : new Map());
  let groups = $derived(item?.seasons ? groupSeasons(item.seasons, episodes, downloads) : []);
  let around = $derived(neighbours(order, id));
  let links = $derived(item ? linksOf(type, item) : []);
  let movieLoad = $derived(type === 'radarr' ? movieDownload(live.queue?.items ?? [], instance.id, id) : null);
  let ratings = $derived(type === 'radarr' ? movieRatings(item?.ratings as Parameters<typeof movieRatings>[0]) : []);
  let scores = $derived(scoresOf(profiles.find((p) => p.id === item?.qualityProfileId)));
  let fileList = $derived(movieFiles.map((f) => movieFileRow(f, scores)));
  let people = $derived(creditRows(credits));
  let current = $derived(episodes.find((e) => e.id === shown) ?? null);
  let allOpen = $derived(groups.length > 0 && groups.every((g) => open.includes(g.number)));
  let profile = $derived(profiles.find((p) => p.id === item?.qualityProfileId)?.name ?? '');
  let tagNames = $derived((item?.tags ?? []).map((t) => tags.find((x) => x.id === t)?.label ?? String(t)).join(', '));
  let total = $derived(item?.statistics?.sizeOnDisk ?? item?.sizeOnDisk ?? 0);
  let scopeTitle = $derived(scope === undefined ? (item?.title ?? '') : `${item?.title ?? ''} · ${seasonLabel(scope)}`);
  const now = new Date();
  let back = $derived(hrefFor({ page: 'app', id: instance.id, area: 'library' }));

  function reveal(node: HTMLElement, wanted: boolean) {
    if (wanted) node.scrollIntoView({ block: 'center' });
  }

  onDestroy(() => leave.abort());

  $effect(() => watchQueue());

  $effect(() => {
    if (type !== 'radarr') return;
    request<typeof credits>('GET', creditsUrl(instance.id, id), undefined, leave.signal).then(
      (c) => !leave.signal.aborted && (credits = c),
      () => {},
    );
  });

  $effect(() => {
    request<{ id: number; title: string }[]>('GET', libraryUrls(type, instance.id).items, undefined, leave.signal).then(
      (list) => !leave.signal.aborted && (order = libraryOrder(list)),
      () => {},
    );
  });

  async function load() {
    const urls = detailUrls(type, instance.id, id);
    const lists = libraryUrls(type, instance.id);
    try {
      const [fresh, eps, p, t, files, more] = await Promise.all([
        request<DetailItem>('GET', urls.item),
        urls.episodes ? request<Episode[]>('GET', urls.episodes) : Promise.resolve([]),
        request<typeof profiles>('GET', lists.profiles),
        request<Tag[]>('GET', lists.tags),
        type === 'radarr' ? request<MovieFileRecord[]>('GET', filesUrl(type, instance.id, id)) : Promise.resolve([]),
        type === 'radarr' ? request<typeof extras>('GET', extraFilesUrl(instance.id, id)) : Promise.resolve([]),
      ]);
      if (leave.signal.aborted) return;
      const first = !item;
      item = fresh;
      episodes = eps;
      profiles = p;
      tags = t;
      movieFiles = files;
      extras = more;
      error = '';
      const target = eps.find((e) => e.id === episode)?.seasonNumber;
      if (first && target !== undefined) {
        open = [target];
        shown = episode ?? null;
        showEpisode = true;
      }
      else if (first && fresh.seasons?.length) open = [Math.max(...fresh.seasons.map((s) => s.seasonNumber))];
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

  const interactive = (target: ReleaseTarget, label: string) => startSearch(instance.id, type, target, `${item!.title} · ${label}`);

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
  }

  function toggleTag(tag: number) {
    form.tags = form.tags.includes(tag) ? form.tags.filter((t) => t !== tag) : [...form.tags, tag];
  }

  function toggle(n: number) {
    open = open.includes(n) ? open.filter((x) => x !== n) : [...open, n];
  }

  function editFile(fileId: number) {
    dialog('files', undefined, fileId);
  }

  function askDeleteFile(fileId: number) {
    doomed = fileId;
    deletingFile = true;
  }

  async function removeFile() {
    const call = deleteFileCall(type, instance.id, doomed!);
    await request(call.method, call.path);
    toast('The file was deleted');
    await load();
  }

  function dialog(kind: 'rename' | 'files' | 'history', season?: number, pick?: number) {
    scope = season;
    fileEdit = pick;
    if (kind === 'rename') renaming = true;
    else if (kind === 'files') showFiles = true;
    else showHistory = true;
  }

  const icons = { refresh: 'refresh', search: 'search', interactive: 'user', rename: 'sitemap', files: 'file', history: 'history', monitoring: 'bookmark', edit: 'edit', delete: 'trash', expand: 'chevron' } as const;

  const doing: Record<string, () => void> = {
    refresh: () => void run(refreshCommand(type, instance.id, id), 'Refresh & scan'),
    search: () => void search(type === 'sonarr' ? { kind: 'series' } : { kind: 'movie' }, 'Search'),
    interactive: () => interactive({ kind: 'movie', id }, 'Interactive search'),
    rename: () => dialog('rename'),
    files: () => dialog('files'),
    history: () => dialog('history'),
    monitoring: () => (monitoring = true),
    edit: askEdit,
    delete: askDelete,
    expand: () => (open = allOpen ? [] : groups.map((g) => g.number)),
  };

  let actions = $derived(
    detailActions(type).map((a) => ({ label: a.key === 'expand' ? (allOpen ? 'Collapse All' : 'Expand All') : a.label, group: a.group, icon: icons[a.key as keyof typeof icons], danger: a.key === 'delete', disabled: busy || !item, onclick: doing[a.key] })),
  );
</script>

<Toolbar label="Details" {actions} menuOnly />

<div class="page">
  <a class="back scrim" href={back}>← Library</a>

  {#if error}
    <Notice>The details could not be loaded: {error}</Notice>
  {:else if !item}
    <Skeleton rows={3} label="Loading…" />
  {/if}
  {#if actionError}
    <Notice>{actionError}</Notice>
  {/if}

  {#if item}
    <Backdrop src={heroUrl(instance.id, id, versions.fanart)} narrow={fanartUrl(instance.id, id, versions.fanart)} height="auto">
      <div class="head">
        <Poster src={coverUrl(instance.id, id, 'poster-500.jpg', versions.poster)} title={item.title} width="clamp(80px, 14vw, 130px)" />
        <div class="titles">
          <h2>
            <button class="mark" aria-pressed={item.monitored} disabled={busy} aria-label={item.monitored ? 'Monitored, click to stop monitoring' : 'Not monitored, click to monitor'} onclick={() => change(monitorItem(type, instance.id, item!, !item!.monitored))}><Icon name="bookmark" size={28} /></button>
            {item.title} <span class="dim">{item.year || ''}</span>
          </h2>
          <span class="chips">
            {#if movieLoad}
              <span class="badge tone info">{downloadLabel(movieLoad)} {Math.round(movieLoad.progress)}%</span>
            {:else}
              <span class="badge">{item.status}</span>
            {/if}
            {#if item.certification}<span class="badge">{item.certification}</span>{/if}
            {#if item.network || item.studio}<span class="badge">{item.network ?? item.studio}</span>{/if}
            {#if !item.monitored}<span class="badge">not monitored</span>{/if}
          </span>
          <span class="line">
            {#if runtimeText(item.runtime)}<span>{runtimeText(item.runtime)}</span>{/if}
            {#if type === 'sonarr' && seriesRating(item.ratings as { value?: number })}<span>{seriesRating(item.ratings as { value?: number })}</span>{/if}
            {#each ratings as r (r.name)}<span title={r.name}>{r.name} {r.text}</span>{/each}
            {#if item.genres?.length}<span>{item.genres.join(', ')}</span>{/if}
            {#if type === 'sonarr' && yearSpan(item)}<span>{yearSpan(item)}</span>{/if}
          </span>
        </div>
        {#if around.prev !== undefined && around.next !== undefined}
          <nav class="steps" aria-label="Library">
            <a class="btn small" href={hrefFor({ page: 'app', id: instance.id, area: 'library', item: around.prev })} aria-label="Previous {type === 'sonarr' ? 'series' : 'movie'}">←</a>
            <a class="btn small" href={hrefFor({ page: 'app', id: instance.id, area: 'library', item: around.next })} aria-label="Next {type === 'sonarr' ? 'series' : 'movie'}">→</a>
          </nav>
        {/if}
      </div>
    </Backdrop>

    <dl class="facts scrim">
      <dt>Path</dt><dd>{item.path}</dd>
      <dt>Profile</dt><dd>{profile}</dd>
      <dt>Size</dt><dd>{sizeText(total)}</dd>
      {#if item.originalLanguage?.name}<dt>Original language</dt><dd>{item.originalLanguage.name}</dd>{/if}
      {#if item.collection?.title}<dt>Collection</dt><dd>{item.collection.title}</dd>{/if}
      {#if links.length}
        <dt>Links</dt>
        <dd class="links">{#each links as l (l.name)}<a href={l.url} target="_blank" rel="noopener noreferrer">{l.name}</a>{/each}</dd>
      {/if}
      {#if tagNames}<dt>Tags</dt><dd>{tagNames}</dd>{/if}
    </dl>
    {#if item.overview}<p class="overview scrim">{item.overview}</p>{/if}
    {#if item.alternateTitles?.length}
      <details class="alt scrim">
        <summary>Alternative titles ({item.alternateTitles.length})</summary>
        <ul>{#each [...new Set(item.alternateTitles.map((a) => a.title))] as t (t)}<li>{t}</li>{/each}</ul>
      </details>
    {/if}

    {#if type === 'radarr'}
      <section class="block scrim">
        <h3>Files</h3>
        {#if fileList.length}
          <table class="list">
            <thead>
              <tr><th>Path</th><th>Media info</th><th>Languages</th><th>Quality</th><th>Formats</th><th>Score</th><th>Size</th><th></th></tr>
            </thead>
            <tbody>
              {#each fileList as f (f.id)}
                <tr>
                  <td data-label="Path" class="path">{f.path}</td>
                  <td data-label="Media info">{f.media}</td>
                  <td data-label="Languages">{f.languages}</td>
                  <td data-label="Quality"><span class="badge">{f.quality}</span></td>
                  <td data-label="Formats">{f.formats}</td>
                  <td data-label="Score"><ScoreCell score={f.score} formats={f.formatList} /></td>
                  <td data-label="Size">{sizeText(f.size)}</td>
                  <td class="row-actions">
                    <button class="btn small ghost" disabled={busy} title="Edit file" aria-label="Edit file {f.path}" onclick={() => editFile(f.id)}><Icon name="edit" size={16} /></button>
                    <button class="btn small ghost danger" disabled={busy} title="Delete file" aria-label="Delete file {f.path}" onclick={() => askDeleteFile(f.id)}><Icon name="trash" size={16} /></button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        {:else}
          <p class="dim">No movie files to manage.</p>
        {/if}
        <h3>Extra files</h3>
        {#if extras.length}
          <ul class="plain">
            {#each extraRows(extras) as x (x.id)}<li><span class="badge">{x.type}</span> {x.name}</li>{/each}
          </ul>
        {:else}
          <p class="dim">No extra files to manage.</p>
        {/if}
      </section>
      {#if people.cast.length || people.crew.length}
        <section class="block scrim">
          <h3>Cast</h3>
          <ul class="people">
            {#each people.cast as c, i (i)}<li><span>{c.name}</span><span class="dim">{c.role}</span></li>{/each}
          </ul>
          <h3>Crew</h3>
          <ul class="people">
            {#each people.crew as c, i (i)}<li><span>{c.name}</span><span class="dim">{c.role}</span></li>{/each}
          </ul>
        </section>
      {/if}
    {/if}

    {#if groups.length}
      <div class="colbar">
        <Menu label="Columns" icon="view">
          {#each episodeColumns as c (c.key)}
            <label class="check"><input type="checkbox" checked={columns.includes(c.key)} onchange={() => setColumns(toggleEpisodeColumn(columns, c.key))} />{c.label}</label>
          {/each}
        </Menu>
      </div>
    {/if}
    {#each groups as g (g.number)}
      <section class="season scrim">
        <div class="season-head">
          <span class="lead">
            <button class="btn ghost small mark" aria-pressed={g.monitored} disabled={busy} aria-label="{g.monitored ? 'Unmonitor' : 'Monitor'} {seasonLabel(g.number)}" onclick={() => change(monitorSeason(instance.id, { ...item!, seasons: item!.seasons ?? [] }, g.number, !g.monitored))}><Icon name="bookmark" size={18} /></button>
            <button class="btn ghost toggle" aria-expanded={open.includes(g.number)} onclick={() => toggle(g.number)}>
              <Icon name="chevron" size={16} />{seasonLabel(g.number)} <span class="badge tone {g.tone}">{g.summary}</span>{#if g.size}<span class="dim size">{sizeText(g.size)}</span>{/if}
            </button>
          </span>
          <span class="icons">
            <button class="btn small ghost" disabled={busy} title="Search" aria-label="Search {seasonLabel(g.number)}" onclick={() => search({ kind: 'season', season: g.number }, `Search of ${seasonLabel(g.number)}`)}><Icon name="search" size={16} /></button>
            <button class="btn small ghost" title="Interactive search" aria-label="Interactive search {seasonLabel(g.number)}" onclick={() => interactive({ kind: 'season', seriesId: id, season: g.number }, seasonLabel(g.number))}><Icon name="user" size={16} /></button>
            <button class="btn small ghost" disabled={busy} title="Preview rename" aria-label="Preview rename {seasonLabel(g.number)}" onclick={() => dialog('rename', g.number)}><Icon name="sitemap" size={16} /></button>
            <button class="btn small ghost" disabled={busy} title="Manage files" aria-label="Manage files {seasonLabel(g.number)}" onclick={() => dialog('files', g.number)}><Icon name="file" size={16} /></button>
            <button class="btn small ghost" title="History" aria-label="History {seasonLabel(g.number)}" onclick={() => dialog('history', g.number)}><Icon name="history" size={16} /></button>
          </span>
        </div>
        {#if open.includes(g.number)}
          <div class="episodes">
            {#each g.episodes as e (e.id)}
              {@const st = episodeState(e, now, downloads.get(episodeCode(e.seasonNumber, e.episodeNumber)))}
              <div class="episode" class:target={e.id === episode} aria-current={e.id === episode ? 'true' : undefined} use:reveal={e.id === episode}>
                <button class="btn small ghost mark" aria-pressed={e.monitored} disabled={busy} aria-label="{e.monitored ? 'Unmonitor' : 'Monitor'} episode {e.episodeNumber}" onclick={(ev) => markEpisode(e, g.episodes.map((x) => x.id), ev.shiftKey)}><Icon name="bookmark" size={16} /></button>
                <span class="num dim">{e.episodeNumber}</span>
                <span class="etitle"><button class="link" onclick={() => ((shown = e.id), (showEpisode = true))}>{e.title}</button>{#if episodeMarker(e)} <span class="badge marker">{episodeMarker(e)}</span>{/if}</span>
                <span class="dim date" title={e.airDateUtc ? when(e.airDateUtc) : undefined}>{dateText(e.airDateUtc ?? '')}</span>
                {#each columns as k (k)}
                  {@const text = episodeCell(k, e)}
                  {#if text}
                    {@const label = episodeColumns.find((c) => c.key === k)?.label}
                    <span class="dim cell" class:long={k === 'path' || k === 'relativePath'} title={k === 'score' ? undefined : label} data-label={label}>{#if k === 'score'}<ScoreCell score={e.episodeFile?.customFormatScore ?? 0} formats={formatRows(e.episodeFile?.customFormats, scores)} />{:else}{text}{/if}</span>
                  {/if}
                {/each}
                <span class="badge" class:ok={st.kind === 'downloaded'} class:err={st.kind === 'missing'} class:tone={st.kind === 'downloading'} class:info={st.kind === 'downloading'}>{st.label}{#if st.kind === 'downloading'} {Math.round(st.progress ?? 0)}%{/if}</span>
                <button class="btn small ghost" disabled={busy} title="Search" aria-label="Search episode {e.episodeNumber}" onclick={() => search({ kind: 'episode', id: e.id }, `Search of episode ${e.episodeNumber}`)}><Icon name="search" size={16} /></button>
                <button class="btn small ghost" title="Interactive search" aria-label="Interactive search episode {e.episodeNumber}" onclick={() => interactive({ kind: 'episode', id: e.id }, `${seasonLabel(g.number)} episode ${e.episodeNumber}`)}><Icon name="user" size={16} /></button>
              </div>
            {:else}
              <p class="dim">No episodes</p>
            {/each}
          </div>
        {/if}
      </section>
    {/each}
  {/if}
</div>

<RenameDialog bind:open={renaming} {type} instance={instance.id} {id} season={scope} title={scopeTitle} onrenamed={load} />
<FilesDialog bind:open={showFiles} preselect={fileEdit} {type} instance={instance.id} {id} season={scope} title={scopeTitle} {episodes} {scores} onchanged={load} />
<HistoryDialog bind:open={showHistory} {type} instance={instance.id} {id} season={scope} {episodes} title={scopeTitle} />
<EpisodeDialog
  bind:open={showEpisode}
  instance={instance.id}
  series={item?.title ?? ''}
  episode={current}
  status={current ? episodeState(current, now, downloads.get(episodeCode(current.seasonNumber, current.episodeNumber))) : null}
  network={item?.network ?? ''}
  {profile}
  {scores}
  {busy}
  onmonitor={() => current && change(monitorEpisodes(instance.id, [current.id], !current.monitored))}
  onsearch={() => current && search({ kind: 'episode', id: current.id }, `Search of episode ${current.episodeNumber}`)}
  oninteractive={() => current && interactive({ kind: 'episode', id: current.id }, `${seasonLabel(current.seasonNumber)} episode ${current.episodeNumber}`)}
/>
<MonitoringDialog bind:open={monitoring} instance={instance.id} {id} title={item?.title ?? ''} onsaved={load} />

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
    <label class="field">
      <span>Monitor new seasons</span>
      <select class="input" bind:value={form.monitorNew}>
        <option value="all">All seasons</option>
        <option value="none">None</option>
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

<ConfirmDialog bind:open={deletingFile} title="Delete file?" label="Delete file" danger onconfirm={removeFile}>
  <p>The file of {item?.title ?? ''} will be deleted from the disk and cannot be restored.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={deleting} title="Delete {item?.title ?? ''}?" label={deleteFiles ? 'Delete with files' : 'Delete'} danger onconfirm={remove}>
  <p>
    {item?.title ?? ''} will be removed from {instance.name || instance.id}.
    {#if deleteFiles}
      <strong>Its files in {item?.path ?? ''}{total ? ` (${sizeText(total)})` : ''} will be deleted from the disk and cannot be restored.</strong>
    {:else}
      Its files stay on the disk.
    {/if}
  </p>
  <label class="check"><input type="checkbox" bind:checked={deleteFiles} />Delete files</label>
  <label class="check"><input type="checkbox" bind:checked={exclusion} />Add import list exclusion</label>
</ConfirmDialog>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }

  .back {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    padding: 0 var(--s3);
    border-radius: var(--radius);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
  }

  .head {
    display: flex;
    align-items: flex-end;
    gap: var(--s4);
    min-height: clamp(240px, 36vw, 380px);
    position: relative;
  }

  .titles {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    min-width: 0;
  }

  .titles h2 {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--s2);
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

  .line {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1) var(--s3);
  }

  .steps {
    display: flex;
    gap: var(--s2);
    position: absolute;
    top: 0;
    right: 0;
  }

  .links {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s3);
  }

  .alt {
    padding: var(--s3) var(--s4);
    border: 1px solid var(--line2);
    border-radius: var(--radius-lg);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
  }

  .alt summary {
    min-height: var(--tap);
    cursor: pointer;
  }

  .alt ul {
    margin: 0;
    padding-left: var(--s4);
  }

  .tone.ok {
    border-color: var(--ok);
    color: var(--ok);
  }

  .tone.err {
    border-color: var(--err);
    color: var(--err);
  }

  .tone.warn {
    border-color: var(--warn);
    color: var(--warn);
  }

  .colbar {
    display: flex;
    justify-content: flex-end;
  }

  .cell {
    flex: none;
    font-size: var(--fs-s);
  }

  .cell.long {
    flex: 1 1 16rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .tone.info {
    border-color: var(--acc);
    color: var(--acc);
  }

  .size {
    margin-left: var(--s2);
    font-size: var(--fs-s);
  }

  .block {
    padding: var(--s3) var(--s4);
    border: 1px solid var(--line2);
    border-radius: var(--radius-lg);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
  }

  .block h3 {
    margin: var(--s2) 0;
    font-size: var(--fs-m);
  }

  .path {
    overflow-wrap: anywhere;
  }

  .row-actions {
    white-space: nowrap;
  }

  .plain,
  .people {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .people {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: var(--s1) var(--s4);
  }

  .people li {
    display: flex;
    flex-direction: column;
  }

  .link {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .link:hover {
    color: var(--acc);
    text-decoration: underline;
  }

  .marker {
    color: var(--acc);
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
    color: var(--dim);
    cursor: pointer;
  }

  .mark[aria-pressed='true'] {
    color: var(--acc);
  }

  .mark[aria-pressed='true'] :global(svg) {
    fill: currentColor;
  }

  .facts,
  .overview {
    padding: var(--s3) var(--s4);
    border: 1px solid var(--line2);
    border-radius: var(--radius-lg);
    background: var(--glass);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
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
  }

  .season-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    padding: var(--s1) var(--s3);
  }

  .lead,
  .icons {
    display: flex;
    align-items: center;
    gap: var(--s1);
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
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s3);
    padding: var(--s1) var(--s3);
    border-bottom: 1px solid var(--line2);
  }

  .episode.target {
    border-radius: var(--radius);
    outline: 2px solid var(--acc);
    outline-offset: -2px;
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
    flex: 1 1 12rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .date {
    flex: none;
    font-size: var(--fs-s);
  }

  @media (max-width: 768px) {
    .cell::before {
      content: attr(data-label) ': ';
    }

    .etitle {
      flex-basis: calc(100% - 140px);
    }
  }
</style>
