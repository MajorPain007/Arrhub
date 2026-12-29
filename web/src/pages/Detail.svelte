<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { onDestroy } from 'svelte';
  import EpisodeDialog from '../components/EpisodeDialog.svelte';
  import Backdrop from '../components/Backdrop.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import ScoreCell from '../components/ScoreCell.svelte';
  import FilesDialog from '../components/FilesDialog.svelte';
  import ImportDialog from '../components/ImportDialog.svelte';
  import HistoryDialog from '../components/HistoryDialog.svelte';
  import Guard from '../components/Guard.svelte';
  import Icon from '../components/Icon.svelte';
  import Menu from '../components/Menu.svelte';
  import MonitoringDialog from '../components/MonitoringDialog.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import RenameDialog from '../components/RenameDialog.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { dateText, sizeText } from '../lib/format.ts';
  import { downloadLabel, downloadsOf, linksOf, movieDownload, movieRatings, runtimeText, seriesRating, stateText, yearSpan } from '../lib/facts.ts';
  import { episodeCell, episodeColumns, episodeColumnsKey, storedEpisodeColumns, toggleEpisodeColumn } from '../lib/epcolumns.ts';
  import { read, write } from '../lib/pick.ts';
  import { live, watchQueue } from '../lib/queue.svelte.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { art } from '../lib/art.svelte.ts';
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
  import { fanartUrl, libraryUrls, orderFor, type Named, type Tag } from '../lib/library.ts';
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
  let assigning = $state(false);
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
  let around = $derived(neighbours(order, id));
  let links = $derived(item ? linksOf(type, item) : []);
  let movieLoad = $derived(type === 'radarr' ? movieDownload(live.queue?.items ?? [], instance.id, id) : null);
  let ratings = $derived(type === 'radarr' ? movieRatings(item?.ratings as Parameters<typeof movieRatings>[0]) : []);
  let scores = $derived(scoresOf(profiles.find((p) => p.id === item?.qualityProfileId)));
  let fileList = $derived(movieFiles.map((f) => movieFileRow(f, scores)));
  let people = $derived(creditRows(credits));
  let current = $derived(episodes.find((e) => e.id === shown) ?? null);
  let allOpen = $derived(!!item?.seasons?.length && item.seasons.every((s) => open.includes(s.seasonNumber)));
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

  $effect(() => {
    if (item) art.title = { instance: instance.id, id, version: versions.fanart ?? '' };
  });

  $effect(() => watchQueue());

  $effect(() => {
    if (type !== 'radarr') return;
    request<typeof credits>('GET', creditsUrl(instance.id, id), undefined, leave.signal).then(
      (c) => !leave.signal.aborted && (credits = c),
      () => {},
    );
  });

  $effect(() => {
    orderFor(instance.id, id, () => request<{ id: number; title: string }[]>('GET', libraryUrls(type, instance.id).items, undefined, leave.signal)).then(
      (list) => !leave.signal.aborted && (order = list),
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
      actionError = t('detail.changeFailed', { error: messageOf(e) });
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
      actionError = t('detail.notStarted', { label, error: messageOf(e) });
      busy = false;
      return;
    }
    toast(t('detail.started', { label }));
    const end = await awaitCommand(() => request('GET', commandStatusUrl(instance.id, started.id)), 1500, 80, leave.signal);
    busy = false;
    if (end.state === 'stopped') return;
    if (end.state === 'completed') {
      toast(t('detail.finished', { label }));
      await load();
    } else if (end.state === 'failed') {
      actionError = t('detail.failed', { label, error: end.message });
    } else {
      toast(t('detail.running', { label }));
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
    toast(t('detail.deleted', { title: item!.title }));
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
    toast(t('collection.saved', { title: item!.title }));
    await load();
  }

  function toggleTag(tag: number) {
    form.tags = form.tags.includes(tag) ? form.tags.filter((x) => x !== tag) : [...form.tags, tag];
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
    toast(t('detail.fileDeleted'));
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
    refresh: () => void run(refreshCommand(type, instance.id, id), t('detail.refresh')),
    search: () => void search(type === 'sonarr' ? { kind: 'series' } : { kind: 'movie' }, t('add.search')),
    interactive: () => interactive({ kind: 'movie', id }, t('detail.interactive')),
    rename: () => dialog('rename'),
    files: () => dialog('files'),
    history: () => dialog('history'),
    monitoring: () => (monitoring = true),
    edit: askEdit,
    delete: askDelete,
    expand: () => (open = allOpen ? [] : (item?.seasons ?? []).map((s) => s.seasonNumber)),
  };

  let actions = $derived(
    detailActions(type).map((a) => ({ label: a.key === 'expand' ? (allOpen ? t('detail.collapseAll') : t('detail.expandAll')) : a.label, group: a.group, icon: icons[a.key as keyof typeof icons], danger: a.key === 'delete', disabled: busy || !item, onclick: doing[a.key] })),
  );
</script>

<Toolbar label={t('episode.tab.details')} {actions} menuOnly />

<div class="page">
  {#if error}
    <Notice>{t('detail.loadFailed', { error })}</Notice>
  {:else if !item}
    <Skeleton rows={3} />
  {/if}
  {#if actionError}
    <Notice>{actionError}</Notice>
  {/if}

  {#if item}
    <div class="hero">
    <Backdrop src={heroUrl(instance.id, id, versions.fanart)} narrow={fanartUrl(instance.id, id, versions.fanart)} height="auto">
      <div class="head">
        <div class="cover"><Poster src={coverUrl(instance.id, id, 'poster-500.jpg', versions.poster)} title={item.title} /></div>
        <div class="titles">
          <h2>
            <button class="mark" aria-pressed={item.monitored} disabled={busy} aria-label={item.monitored ? t('detail.monitoredClick') : t('detail.unmonitoredClick')} onclick={() => change(monitorItem(type, instance.id, item!, !item!.monitored))}><Icon name="bookmark" size={36} /></button>
            <span class="name">{item.title}</span>
          </h2>
          <span class="line">
            {#if item.certification}<span class="cert">{item.certification}</span>{/if}
            {#if type === 'radarr' && item.year}<span>{item.year}</span>{/if}
            {#if runtimeText(item.runtime)}<span>{runtimeText(item.runtime)}</span>{/if}
            {#if type === 'sonarr' && seriesRating(item.ratings as { value?: number })}<span>{seriesRating(item.ratings as { value?: number })}</span>{/if}
            {#each ratings as r (r.name)}<span title={r.name}>{r.name} {r.text}</span>{/each}
            {#if type === 'sonarr' && item.genres?.length}<span>{item.genres.join(', ')}</span>{/if}
            {#if type === 'sonarr' && yearSpan(item)}<span>{yearSpan(item)}</span>{/if}
          </span>
          <dl class="facts {type}">
            {@render fact(t('lib.col.path'), item.path)}
            {#if type === 'radarr'}{@render fact(t('lib.col.status'), movieLoad ? `${downloadLabel(movieLoad)} ${Math.round(movieLoad.progress)}%` : stateText(item.status))}{/if}
            {#if type === 'sonarr'}{@render fact(t('act.col.size'), sizeText(total))}{/if}
            {@render fact(t('detail.profile'), profile)}
            {#if type === 'radarr'}{@render fact(t('act.col.size'), sizeText(total))}{/if}
            {#if type === 'sonarr'}
              {@render fact(t('wanted.monitored'), t(item.monitored ? 'wanted.monitored' : 'detail.notMonitored'))}
              {@render fact(t('lib.col.status'), stateText(item.status))}
            {/if}
            {@render fact(t('lib.col.collection'), item.collection?.title)}
            {@render fact(t('lib.col.language'), item.originalLanguage?.name)}
            {@render fact(t(type === 'sonarr' ? 'lib.col.network' : 'lib.col.studio'), item.network ?? item.studio)}
            {#if type === 'radarr'}{@render fact(t('lib.col.genres'), item.genres?.join(', '))}{/if}
            {@render fact(t('lib.col.tags'), tagNames)}
            {#if links.length}
              <div><dt>{t('detail.links')}</dt><dd class="links">{#each links as l (l.name)}<a href={l.url} target="_blank" rel="noopener noreferrer">{l.name}</a>{/each}</dd></div>
            {/if}
          </dl>
          {#if item.overview}<p class="overview">{item.overview}</p>{/if}
        </div>
        {#if around.prev !== undefined && around.next !== undefined}
          <nav class="steps" aria-label={t('menu.library')}>
            <a class="btn small" href={hrefFor({ page: 'app', id: instance.id, area: 'library', item: around.prev })} aria-label={t(`detail.previous.${type}`)}>←</a>
            <a class="btn small" href={hrefFor({ page: 'app', id: instance.id, area: 'library', item: around.next })} aria-label={t(`detail.next.${type}`)}>→</a>
          </nav>
        {/if}
      </div>
    </Backdrop>
    </div>

    {#if type === 'radarr'}
      <Guard>
      <section class="block">
        <h3>{t('detail.files')}</h3>
        {#if fileList.length}
          <table class="list">
            <thead>
              <tr><th>{t('lib.col.path')}</th><th>{t('episode.mediaInfo')}</th><th>{t('act.col.languages')}</th><th>{t('act.col.quality')}</th><th>{t('lib.epcol.formats')}</th><th>{t('lib.epcol.score')}</th><th>{t('act.col.size')}</th><th></th></tr>
            </thead>
            <tbody>
              {#each fileList as f (f.id)}
                <tr>
                  <td data-label={t('lib.col.path')} class="path">{f.path}</td>
                  <td data-label={t('episode.mediaInfo')}>{f.media}</td>
                  <td data-label={t('act.col.languages')}>{f.languages}</td>
                  <td data-label={t('act.col.quality')}><span class="badge">{f.quality}</span></td>
                  <td data-label={t('lib.epcol.formats')}>{f.formats}</td>
                  <td data-label={t('lib.epcol.score')}><ScoreCell score={f.score} formats={f.formatList} /></td>
                  <td data-label={t('act.col.size')}>{sizeText(f.size)}</td>
                  <td class="row-actions">
                    <button class="btn small ghost" disabled={busy} title={t('detail.editFile')} aria-label={t('detail.editFileOf', { path: f.path })} onclick={() => editFile(f.id)}><Icon name="edit" size={16} /></button>
                    <button class="btn small ghost danger" disabled={busy} title={t('detail.deleteFile')} aria-label={t('detail.deleteFileOf', { path: f.path })} onclick={() => askDeleteFile(f.id)}><Icon name="trash" size={16} /></button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        {:else}
          <p class="dim">{t('detail.noMovieFiles')}</p>
        {/if}
        <h3>{t('detail.extraFiles')}</h3>
        {#if extras.length}
          <ul class="plain">
            {#each extraRows(extras) as x (x.id)}<li><span class="badge">{x.type}</span> {x.name}</li>{/each}
          </ul>
        {:else}
          <p class="dim">{t('detail.noExtraFiles')}</p>
        {/if}
      </section>
      </Guard>
      {#if people.cast.length || people.crew.length}
        <Guard>
        <section class="block">
          <h3>{t('detail.cast')}</h3>
          <ul class="people">
            {#each people.cast as c, i (i)}<li><span>{c.name}</span><span class="dim">{c.role}</span></li>{/each}
          </ul>
          <h3>{t('detail.crew')}</h3>
          <ul class="people">
            {#each people.crew as c, i (i)}<li><span>{c.name}</span><span class="dim">{c.role}</span></li>{/each}
          </ul>
        </section>
        </Guard>
      {/if}
    {/if}

    <Guard>
    {@const groups = item?.seasons ? groupSeasons(item.seasons, episodes, downloads) : []}
    {#if groups.length && narrow.on}<div class="colbar">{@render picker()}</div>{/if}
    {#each groups as g (g.number)}
      <Guard>
      <section class="season">
        <div class="season-head">
          <span class="lead">
            <button class="btn ghost small mark" aria-pressed={g.monitored} disabled={busy} aria-label={t(g.monitored ? 'detail.unmonitorOf' : 'detail.monitorOf', { name: seasonLabel(g.number) })} onclick={() => change(monitorSeason(instance.id, { ...item!, seasons: item!.seasons ?? [] }, g.number, !g.monitored))}><Icon name="bookmark" size={18} /></button>
            <span class="sname">{seasonLabel(g.number)}</span> <span class="badge tone {g.tone}">{g.summary}</span>{#if g.size}<span class="dim size">{sizeText(g.size)}</span>{/if}
          </span>
          <button class="btn ghost toggle" aria-expanded={open.includes(g.number)} aria-label={seasonLabel(g.number)} onclick={() => toggle(g.number)}><Icon name="chevron" size={22} /></button>
          <span class="icons">
            <button class="btn small ghost" disabled={busy} title={t('add.search')} aria-label={t('detail.searchOf', { name: seasonLabel(g.number) })} onclick={() => search({ kind: 'season', season: g.number }, t('detail.searchOf', { name: seasonLabel(g.number) }))}><Icon name="search" size={16} /></button>
            <button class="btn small ghost" title={t('detail.interactive')} aria-label={t('wanted.interactiveOf', { title: seasonLabel(g.number) })} onclick={() => interactive({ kind: 'season', seriesId: id, season: g.number }, seasonLabel(g.number))}><Icon name="user" size={16} /></button>
            <button class="btn small ghost" disabled={busy} title={t('detail.previewRename')} aria-label={t('detail.previewRenameOf', { name: seasonLabel(g.number) })} onclick={() => dialog('rename', g.number)}><Icon name="sitemap" size={16} /></button>
            <button class="btn small ghost" disabled={busy} title={t('detail.manageEpisodes')} aria-label={t('detail.manageFilesOf', { name: seasonLabel(g.number) })} onclick={() => dialog('files', g.number)}><Icon name="file" size={16} /></button>
            <button class="btn small ghost" title={t('detail.history')} aria-label={t('detail.historyOfSeason', { name: seasonLabel(g.number) })} onclick={() => dialog('history', g.number)}><Icon name="history" size={16} /></button>
          </span>
        </div>
        {#if open.includes(g.number)}
          {#if g.episodes.length === 0}
            <p class="none">{t('detail.noEpisodes')}</p>
          {:else}
          <table class="list episodes">
            <thead>
              <tr>
                <th aria-label={t('wanted.monitored')}></th>
                <th class="num">#</th>
                <th>{t('lib.col.title')}</th>
                <th>{t('wanted.airDate')}</th>
                {#each columns as k (k)}<th>{episodeColumns.find((c) => c.key === k)?.label}</th>{/each}
                <th>{t('lib.col.status')}</th>
                <th class="acts">{#if !narrow.on}{@render picker()}{/if}</th>
              </tr>
            </thead>
            <tbody>
              {#each g.episodes as e (e.id)}
                {@const spoken = `${seasonLabel(g.number)} ${t('detail.episodeN', { n: e.episodeNumber })}`}
                {@const st = episodeState(e, now, downloads.get(episodeCode(e.seasonNumber, e.episodeNumber)))}
                <tr class="episode" class:target={e.id === episode} aria-current={e.id === episode ? 'true' : undefined} use:reveal={e.id === episode}>
                  <td class="flag"><button class="btn small ghost mark" aria-pressed={e.monitored} disabled={busy} aria-label={t(e.monitored ? 'detail.unmonitorOf' : 'detail.monitorOf', { name: spoken })} onclick={(ev) => markEpisode(e, g.episodes.map((x) => x.id), ev.shiftKey)}><Icon name="bookmark" size={16} /></button></td>
                  <td class="num">{e.episodeNumber}</td>
                  <td class="etitle"><button class="link" onclick={() => ((shown = e.id), (showEpisode = true))}>{e.title}</button>{#if episodeMarker(e)} <span class="badge marker">{episodeMarker(e)}</span>{/if}</td>
                  <td class="date" title={e.airDateUtc ? when(e.airDateUtc) : undefined}>{dateText(e.airDateUtc ?? '')}</td>
                  {#each columns as k (k)}
                    {@const label = episodeColumns.find((c) => c.key === k)?.label}
                    {@const text = episodeCell(k, e)}
                    <td class="cell" class:long={k === 'path' || k === 'relativePath'} data-label={label}>{#if text}{#if k === 'score'}<ScoreCell score={e.episodeFile?.customFormatScore ?? 0} formats={formatRows(e.episodeFile?.customFormats, scores)} />{:else}{text}{/if}{/if}</td>
                  {/each}
                  <td class="state"><span class="badge" class:ok={st.kind === 'downloaded'} class:err={st.kind === 'missing'} class:tone={st.kind === 'downloading'} class:info={st.kind === 'downloading'}>{st.label}{#if st.kind === 'downloading'} {Math.round(st.progress ?? 0)}%{/if}</span></td>
                  <td class="acts">
                    <button class="btn small ghost" disabled={busy} title={t('add.search')} aria-label={t('detail.searchOf', { name: spoken })} onclick={() => search({ kind: 'episode', id: e.id }, t('detail.searchOf', { name: spoken }))}><Icon name="search" size={16} /></button>
                    <button class="btn small ghost" title={t('detail.interactive')} aria-label={t('wanted.interactiveOf', { title: spoken })} onclick={() => interactive({ kind: 'episode', id: e.id }, spoken)}><Icon name="user" size={16} /></button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
          {/if}
        {/if}
      </section>
      </Guard>
    {/each}
    </Guard>
    {#if item.alternateTitles?.length}
      <details class="alt">
        <summary>{t('detail.altTitles', { count: item.alternateTitles.length })}</summary>
        <ul>{#each [...new Set(item.alternateTitles.map((a) => a.title))] as alt (alt)}<li>{alt}</li>{/each}</ul>
      </details>
    {/if}
  {/if}
</div>

{#snippet fact(label: string, value?: string)}
  {#if value}<div><dt>{label}</dt><dd>{value}</dd></div>{/if}
{/snippet}

{#snippet picker()}
  <Menu label={t('detail.columns')} icon="settings" iconly>
    {#each episodeColumns as c (c.key)}
      <label class="check"><input type="checkbox" checked={columns.includes(c.key)} onchange={() => setColumns(toggleEpisodeColumn(columns, c.key))} />{c.label}</label>
    {/each}
  </Menu>
{/snippet}

<RenameDialog bind:open={renaming} {type} instance={instance.id} {id} season={scope} title={scopeTitle} onrenamed={load} />
<FilesDialog bind:open={showFiles} preselect={fileEdit} {type} instance={instance.id} {id} season={scope} title={scopeTitle} {episodes} {scores} onchanged={load} onassign={() => ((showFiles = false), (assigning = true))} />
<ImportDialog bind:open={assigning} {instance} item={id} title={item?.title} ondone={() => void load().then(() => (showFiles = true))} />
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
  onsearch={() => current && search({ kind: 'episode', id: current.id }, t('detail.searchOf', { name: t('detail.episodeN', { n: current.episodeNumber }) }))}
  oninteractive={() => current && interactive({ kind: 'episode', id: current.id }, `${seasonLabel(current.seasonNumber)} ${t('detail.episodeN', { n: current.episodeNumber })}`)}
/>
<MonitoringDialog bind:open={monitoring} instance={instance.id} {id} title={item?.title ?? ''} onsaved={load} />

<ConfirmDialog bind:open={editing} title={t('collection.editOf', { title: item?.title ?? '' })} label={t('files.save')} onconfirm={save}>
  <label class="check"><input type="checkbox" bind:checked={form.monitored} />{t('wanted.monitored')}</label>
  <label class="field">
    <span>{t('lib.col.profile')}</span>
    <select class="input" bind:value={form.profile}>
      {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
    </select>
  </label>
  <label class="field">
    <span>{t('lib.col.path')}</span>
    <input class="input" bind:value={form.path} />
  </label>
  {#if item && pathChanged(item, form)}
    <label class="check"><input type="checkbox" bind:checked={moveFiles} />{t('detail.moveFiles')}</label>
  {/if}
  {#if type === 'sonarr'}
    <label class="field">
      <span>{t('lib.col.type')}</span>
      <select class="input" bind:value={form.seriesType}>
        {#each seriesTypes as s (s)}<option value={s}>{stateText(s)}</option>{/each}
      </select>
    </label>
    <label class="field">
      <span>{t('lib.col.monitorNew')}</span>
      <select class="input" bind:value={form.monitorNew}>
        <option value="all">{t('detail.allSeasons')}</option>
        <option value="none">{t('lib.state.none')}</option>
      </select>
    </label>
    <label class="check"><input type="checkbox" bind:checked={form.seasonFolder} />{t('add.seasonFolders')}</label>
  {:else}
    <label class="field">
      <span>{t('lib.col.minAvailability')}</span>
      <select class="input" bind:value={form.availability}>
        {#each availabilities as a (a)}<option value={a}>{stateText(a)}</option>{/each}
      </select>
    </label>
  {/if}
  {#if tags.length}
    <div class="field" role="group" aria-label={t('lib.col.tags')}>
      <span>{t('lib.col.tags')}</span>
      {#each tags as tag (tag.id)}
        <label class="check"><input type="checkbox" checked={form.tags.includes(tag.id)} onchange={() => toggleTag(tag.id)} />{tag.label}</label>
      {/each}
    </div>
  {/if}
</ConfirmDialog>

<ConfirmDialog bind:open={deletingFile} title={t('detail.deleteFileAsk')} label={t('detail.deleteFile')} danger onconfirm={removeFile}>
  <p>{t('detail.deleteFileHint', { title: item?.title ?? '' })}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={deleting} title={t('detail.deleteAsk', { title: item?.title ?? '' })} label={deleteFiles ? t('detail.deleteWithFiles') : t('common.delete')} danger onconfirm={remove}>
  <p>
    {t('detail.removedFrom', { title: item?.title ?? '', name: instance.name || instance.id })}
    {#if deleteFiles}
      <strong>{t('detail.filesDeleted', { path: total ? `${item?.path ?? ''} (${sizeText(total)})` : (item?.path ?? '') })}</strong>
    {:else}
      {t('detail.filesStay')}
    {/if}
  </p>
  <label class="check"><input type="checkbox" bind:checked={deleteFiles} />{t('detail.deleteFiles')}</label>
  <label class="check"><input type="checkbox" bind:checked={exclusion} />{t('detail.exclusion')}</label>
</ConfirmDialog>

<style>
  .hero :global(.backdrop::after) {
    background: var(--hero-shade);
  }

  .hero {
    --radius-lg: 0;
    margin: calc(var(--pad) * -1) calc((var(--pad) + var(--safe-right)) * -1) var(--s3) calc((var(--pad) + var(--safe-left)) * -1);
  }

  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }

  .head {
    display: flex;
    gap: var(--s5);
    position: relative;
  }

  .cover {
    flex: none;
    width: clamp(90px, 20vw, 250px);
  }

  .titles {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--s3);
    min-width: 0;
  }

  .titles h2 {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--s2);
    margin: 0;
    padding-right: 90px;
    font-size: clamp(24px, 4vw, 48px);
    font-weight: 300;
    line-height: 1.15;
    overflow-wrap: anywhere;
  }

  @media (max-width: 768px) {
    .titles .mark {
      border-radius: var(--radius);
      background: var(--scrim);
    }

    .titles h2 .name {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
      line-clamp: 3;
      overflow: hidden;
    }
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
    align-items: center;
    gap: var(--s1) var(--s4);
    font-size: 20px;
  }

  .cert {
    padding: 0 var(--s1);
    border: 1px solid currentColor;
    border-radius: var(--radius);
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
    background: var(--ok);
  }

  .tone.err {
    border-color: var(--err);
    background: var(--err);
  }

  .tone.warn {
    border-color: var(--warn);
    background: var(--warn);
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
    background: var(--acc);
  }

  .size {
    margin-left: var(--s2);
    font-size: var(--fs-s);
  }

  .block h3 {
    margin: var(--s4) 0;
    padding-bottom: 5px;
    border-bottom: 1px solid var(--line3);
    font-size: 21px;
    font-weight: 400;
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

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin: 0;
  }

  .facts div {
    min-width: 0;
  }

  .facts dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .facts.sonarr div {
    display: flex;
    padding: 2px var(--s2);
    border-radius: var(--radius);
    background: var(--shade);
    font-size: 16px;
  }

  .facts.sonarr dt {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .facts.radarr {
    gap: var(--s2) var(--s5);
  }

  .facts.radarr dt {
    font-size: var(--fs-s);
  }

  .facts.radarr dd {
    font-size: 17px;
  }

  .overview {
    margin: 0;
  }

  .season {
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--glass);
  }

  .season-head {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: var(--s2);
    padding: var(--s2) var(--s3);
  }

  .season-head .icons {
    justify-content: flex-end;
  }

  .sname {
    margin-right: var(--s1);
    font-size: var(--fs-xxl);
    font-weight: 300;
  }

  .none {
    margin: 0;
    padding: var(--s3);
    border-top: 1px solid var(--line2);
    color: var(--dim);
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
    border-top: 1px solid var(--line2);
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
    width: 50px;
    text-align: right;
  }

  .flag {
    width: 40px;
  }

  @media (max-width: 768px) {
    .head {
      flex-wrap: wrap;
      gap: var(--s3);
    }

    .cover {
      display: none;
    }

    .line,
    .facts.sonarr div {
      font-size: var(--fs);
    }

    .season-head {
      grid-template-columns: 1fr auto;
    }

    .season-head .icons {
      grid-column: 1 / -1;
      justify-content: space-between;
    }
  }

  .etitle {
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
