<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { onDestroy, type ComponentProps, type Snippet } from 'svelte';
  import EpisodeDialog from '../components/EpisodeDialog.svelte';
  import Backdrop from '../components/Backdrop.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Explain from '../components/Explain.svelte';
  import ScoreCell from '../components/ScoreCell.svelte';
  import ImportDialog from '../components/ImportDialog.svelte';
  import MovieFileDialog from '../components/MovieFileDialog.svelte';
  import HistoryDialog from '../components/HistoryDialog.svelte';
  import Guard from '../components/Guard.svelte';
  import Icon from '../components/Icon.svelte';
  import MonitoringDialog from '../components/MonitoringDialog.svelte';
  import Notice from '../components/Notice.svelte';
  import FieldPicker from '../components/FieldPicker.svelte';
  import OptionsHead from '../components/OptionsHead.svelte';
  import PathInput from '../components/PathInput.svelte';
  import Popover from '../components/Popover.svelte';
  import ProviderArea from '../components/ProviderArea.svelte';
  import Poster from '../components/Poster.svelte';
  import TagInput from '../components/TagInput.svelte';
  import RootFolderDialog from '../components/RootFolderDialog.svelte';
  import RenameDialog from '../components/RenameDialog.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { dateText, sizeText } from '../lib/format.ts';
  import { downloadLabel, downloadsOf, linksOf, movieDownload, movieRatings, personLink, runtimeText, seriesRating, stateText, yearSpan } from '../lib/facts.ts';
  import { episodeCell, episodeColumns, episodeColumnsKey, storedEpisodeColumns } from '../lib/epcolumns.ts';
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
    type Person,
    type EditForm,
    type Episode,
    type Target,
  } from '../lib/detail.ts';
  import type { Instance } from '../lib/instances.ts';
  import { formatRows, scoresOf, type ReleaseTarget } from '../lib/releases.ts';
  import { startSearch } from '../lib/searches.svelte.ts';
  import { availabilities, newItems, seriesTypes, typeLabel } from '../lib/add.ts';
  import { look } from '../lib/look.svelte.ts';
  import { newPersonList, personList } from '../lib/importlist.ts';
  import type { Provider } from '../lib/providers.ts';
  import { fanartUrl, libraryUrls, orderFor, type Named, type Tag } from '../lib/library.ts';
  import { apiBase } from '../lib/system.ts';
  import { when } from '../lib/tokens.ts';
  import { episodeCode } from '../lib/wanted.ts';
  import { detailHref, hrefFor } from '../lib/router.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { ArrType } from '../lib/wanted.ts';
  import type { Call } from '../lib/activity.ts';
  import { deleteFileCall, filesUrl } from '../lib/files.ts';

  let { instance, id, episode }: { instance: Instance; id: number; episode?: number } = $props();
  let type = $derived(instance.type as ArrType);
  let base = $derived(apiBase(instance.id, instance.type));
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
  let rooting = $state(false);
  let form = $state<EditForm>(editForm('sonarr', { id: 0, title: '', year: 0, status: '', monitored: true, path: '', qualityProfileId: 0, tags: [] }));
  let moveFiles = $state(editDefaults().moveFiles);
  let renaming = $state(false);
  let showFiles = $state(false);
  let editingFile = $state(false);
  let showHistory = $state(false);
  let monitoring = $state(false);
  let optioning = $state(false);
  let scope = $state<number | undefined>(undefined);
  let order = $state<number[]>([]);
  let shown = $state<number | null>(null);
  let showEpisode = $state(false);
  let movieFiles = $state<MovieFileRecord[]>([]);
  let extras = $state<{ id: number; type?: string; relativePath?: string }[]>([]);
  let credits = $state<Parameters<typeof creditRows>[0]>([]);
  let fileEdit = $state<number | undefined>(undefined);
  let importLists = $state<Provider[] | null>(null);
  let listDialog = $state<ProviderArea>();
  let touchX = 0;
  let doomed = $state<number | null>(null);
  let deletingFile = $state(false);

  let downloads = $derived(type === 'sonarr' ? downloadsOf(live.queue?.items ?? [], instance.id, id) : new Map());
  let around = $derived(neighbours(order, id));
  let links = $derived(item ? linksOf(type, item) : []);
  let movieLoad = $derived(type === 'radarr' ? movieDownload(live.queue?.items ?? [], instance.id, id) : null);
  let ratings = $derived(type === 'radarr' ? movieRatings(item?.ratings as Parameters<typeof movieRatings>[0]) : []);
  let releases = $derived(
    (
      [
        ['lib.col.inCinemas', item?.inCinemas],
        ['lib.col.digital', item?.digitalRelease],
        ['lib.col.physical', item?.physicalRelease],
      ] as const
    ).filter((r) => r[1]),
  );
  let fileCount = $derived(item?.statistics?.episodeFileCount ?? 0);
  let altTitles = $derived([...new Set((item?.alternateTitles ?? []).map((a) => a.title))]);
  let scores = $derived(scoresOf(profiles.find((p) => p.id === item?.qualityProfileId)));
  let fileList = $derived(movieFiles.map((f) => movieFileRow(f, scores)));
  let people = $derived(creditRows(credits, instance.id));
  let current = $derived(episodes.find((e) => e.id === shown) ?? null);
  let allOpen = $derived(!!item?.seasons?.length && item.seasons.every((s) => open.includes(s.seasonNumber)));
  let profile = $derived(profiles.find((p) => p.id === item?.qualityProfileId)?.name ?? '');
  let tagNames = $derived((item?.tags ?? []).map((t) => tags.find((x) => x.id === t)?.label ?? String(t)).join(', '));
  let total = $derived(item?.statistics?.sizeOnDisk ?? item?.sizeOnDisk ?? 0);
  const movieStates = { downloading: 'calendar.status.downloading', complete: 'calendar.status.downloaded', missing: 'calendar.status.missing', unmonitored: 'calendar.status.missing', running: 'detail.notAvailable' } as const;
  let movieKind = $derived<keyof typeof movieStates>(movieLoad ? 'downloading' : total ? 'complete' : !item?.monitored ? 'unmonitored' : item.isAvailable ? 'missing' : 'running');
  let scopeTitle = $derived(scope === undefined ? (item?.title ?? '') : `${item?.title ?? ''} · ${seasonLabel(scope)}`);
  const stateIcons = { downloading: 'grabbed', missing: 'alert', unaired: 'clock', unmonitored: 'unmonitored', downloaded: 'done' } as const;
  const now = new Date();
  let back = $derived(hrefFor({ page: 'app', id: instance.id, area: 'library' }));

  function reveal(node: HTMLElement, wanted: boolean) {
    if (wanted) node.scrollIntoView({ block: 'center' });
  }

  onDestroy(() => leave.abort());

  function step(to?: number) {
    if (type === 'radarr' && to !== undefined && !look.menu && !document.querySelector('dialog[open]')) location.hash = detailHref(instance.id, to);
  }

  function touch(e: TouchEvent) {
    const at = e.touches[0];
    touchX = e.touches.length === 1 && at.pageX >= 50 && at.pageY <= 470 ? at.pageX : 0;
  }

  function release(e: TouchEvent) {
    const moved = touchX ? e.changedTouches[0].pageX - touchX : 0;
    touchX = 0;
    if (Math.abs(moved) > 100) step(moved > 0 ? around.prev : around.next);
  }

  function key(e: KeyboardEvent) {
    if (e.target !== document.body || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft') step(around.prev);
    if (e.key === 'ArrowRight') step(around.next);
  }

  async function follow(p: Person) {
    const known = personList(importLists, p.tmdbId!);
    if (known) return listDialog!.edit(known);
    try {
      const schemas = await request<Provider[]>('GET', `${base}/importlist/schema`);
      listDialog!.create(newPersonList(schemas, p.name, p.tmdbId!));
    } catch (e) {
      actionError = messageOf(e);
    }
  }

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

  const interactive = (target: ReleaseTarget, label = '') => startSearch(instance.id, type, target, label ? `${item!.title} - ${label}` : `${item!.title} (${item!.year})`);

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


  function toggle(n: number) {
    open = open.includes(n) ? open.filter((x) => x !== n) : [...open, n];
  }

  function editFile(fileId: number) {
    fileEdit = fileId;
    editingFile = true;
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

  function dialog(kind: 'rename' | 'files' | 'history', season?: number) {
    scope = season;
    if (kind === 'rename') renaming = true;
    else if (kind === 'files') showFiles = true;
    else showHistory = true;
  }

  const icons = { refresh: 'refresh', search: 'search', interactive: 'user', rename: 'sitemap', files: 'file', history: 'history', monitoring: 'bookmark', edit: 'edit', delete: 'trash', expand: 'expand' } as const;

  const doing: Record<string, () => void> = {
    refresh: () => void run(refreshCommand(type, instance.id, id), t('detail.refresh')),
    search: () => void search(type === 'sonarr' ? { kind: 'series' } : { kind: 'movie' }, t('add.search')),
    interactive: () => interactive({ kind: 'movie', id }),
    rename: () => dialog('rename'),
    files: () => dialog('files'),
    history: () => dialog('history'),
    monitoring: () => (monitoring = true),
    edit: askEdit,
    delete: askDelete,
    expand: () => (open = allOpen ? [] : (item?.seasons ?? []).map((s) => s.seasonNumber)),
  };

  let actions = $derived(
    detailActions(type).map((a) => ({ label: a.key === 'expand' ? (allOpen ? t('detail.collapseAll') : t('detail.expandAll')) : a.label, group: a.group, end: a.key === 'expand', icon: icons[a.key as keyof typeof icons], danger: a.key === 'delete', disabled: busy || !item || (a.key === 'rename' && !total), onclick: doing[a.key] })),
  );
</script>

<svelte:window onkeyup={key} ontouchstart={touch} ontouchend={release} />

<Toolbar label={t('episode.tab.details')} {actions} />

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
            <button class="mark" aria-pressed={item.monitored} disabled={busy} title={item.monitored ? t('detail.monitoredClick') : t('detail.unmonitoredClick')} aria-label={item.monitored ? t('detail.monitoredClick') : t('detail.unmonitoredClick')} onclick={() => change(monitorItem(type, instance.id, item!, !item!.monitored))}><Icon name={item.monitored ? 'bookmark' : 'unmonitored'} size={40} /></button>
            <span class="name">{item.title}</span>
            {#if altTitles.length}
              <span class="alt"><Popover label={t('detail.altTitles')} title={t('detail.altTitles')}>
                {#snippet trigger()}<Icon name="clone" size={20} />{/snippet}
                <ul>{#each altTitles as alt (alt)}<li>{alt}</li>{/each}</ul>
              </Popover></span>
            {/if}
          </h2>
          <span class="line">
            {#if type === 'radarr' && item.certification}<span class="cert">{item.certification}</span>{/if}
            {#if type === 'radarr' && item.year}
              {#snippet year()}{item!.year}{/snippet}
              {#if releases.length}<Popover title={t('detail.releaseDates')} trigger={year}><dl>{#each releases as [k, at] (k)}<dt>{t(k)}</dt><dd>{dateText(at!)}</dd>{/each}</dl></Popover>{:else}<span>{@render year()}</span>{/if}
            {/if}
            {#if runtimeText(item.runtime)}<span>{runtimeText(item.runtime)}</span>{/if}
            {#if type === 'sonarr' && seriesRating(item.ratings as { value?: number })}{@render voted((item.ratings as { votes?: number }).votes ?? 0, heart)}{/if}
            {#if type === 'sonarr' && item.genres?.length}<span>{item.genres.slice(0, 3).join(', ')}</span>{/if}
            {#if type === 'sonarr' && yearSpan(item)}<span>{yearSpan(item)}</span>{/if}
            {#if type === 'radarr' && links.length}{@render linkPop(false)}{/if}
          </span>
          {#if ratings.length}<span class="line">{#each ratings as r (r.name)}{#snippet score()}<span><small>{r.name}</small> {r.text}</span>{/snippet}{#if r.votes === undefined}{@render score()}{:else}{@render voted(r.votes, score)}{/if}{/each}</span>{/if}
          {#if type === 'sonarr'}
            <ul class="labels">
              {@render tagged('folder', t('lib.col.path'), item.path)}
              <li><Popover>{#snippet trigger()}<Icon name="disk" size={17} /><span class="sr">{t('act.col.size')}:</span>{sizeText(total)}{/snippet}{fileCount > 1 ? t('detail.files.many', { episodeFileCount: fileCount }) : t(fileCount ? 'detail.files.one' : 'detail.files.none')}</Popover></li>
              {@render tagged('user', t('lib.col.profile'), profile)}
              {@render tagged(item.monitored ? 'bookmark' : 'unmonitored', t('wanted.monitored'), t(item.monitored ? 'wanted.monitored' : 'detail.notMonitored'))}
              {@render tagged(item.status === 'continuing' ? 'play' : 'stop', t('lib.col.status'), stateText(item.status))}
              {@render tagged('language', t('lib.col.language'), item.originalLanguage?.name)}
              {@render tagged('network', t('lib.col.network'), item.network)}
              {#if links.length}<li>{@render linkPop(true)}</li>{/if}
              {@render tagged('tags', t('lib.col.tags'), tagNames)}
            </ul>
          {:else}
            <dl class="facts">
              {@render fact(t('lib.col.path'), item.path)}
              <div><dt>{t('lib.col.status')}</dt><dd class="state {movieKind}">{movieLoad ? `${downloadLabel(movieLoad)} ${Math.round(movieLoad.progress)}%` : t(movieStates[movieKind])}</dd></div>
              {@render fact(t('lib.col.profile'), profile)}
              {@render fact(t('act.col.size'), sizeText(total))}
              {@render fact(t('lib.col.collection'), item.collection?.title)}
              {@render fact(t('lib.col.language'), item.originalLanguage?.name)}
              {@render fact(t('lib.col.studio'), item.studio)}
              {@render fact(t('lib.col.genres'), item.genres?.join(', '))}
              {@render fact(t('lib.col.tags'), tagNames)}
            </dl>
          {/if}
          {#if item.overview}<p class="overview">{item.overview}</p>{/if}
          {#if type === 'sonarr'}<p class="source"><a href={hrefFor({ page: 'app', id: instance.id, area: 'settings', sub: 'metadatasource' })}>{t('detail.metadataBy', { provider: 'TheTVDB' })}</a></p>{/if}
        </div>
        {#if around.prev !== undefined && around.next !== undefined}
          <nav class="steps" aria-label={t('menu.library')}>
            <a href={hrefFor({ page: 'app', id: instance.id, area: 'library', item: around.prev })} aria-label={t(`detail.previous.${type}`)}><Icon name="back" size={30} /></a>
            <a href={hrefFor({ page: 'app', id: instance.id, area: 'library', item: around.next })} aria-label={t(`detail.next.${type}`)}><Icon name="next" size={30} /></a>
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
          <p class="boxed">{t('detail.noMovieFiles')}</p>
        {/if}
        {#if extras.length}
          <ul class="plain">
            {#each extraRows(extras) as x (x.id)}<li><span class="badge">{x.type}</span> {x.name}</li>{/each}
          </ul>
        {:else}
          <p class="boxed">{t('detail.noExtraFiles')}</p>
        {/if}
      </section>
      </Guard>
      {#if people.cast.length || people.crew.length}
        <Guard>
        <section class="block">
          {#if people.cast.length}<h3>{t('detail.cast')}</h3>{@render faces(people.cast)}{/if}
          {#if people.crew.length}<h3>{t('detail.crew')}</h3>{@render faces(people.crew)}{/if}
        </section>
        </Guard>
      {/if}
    {/if}

    <Guard>
    {@const groups = item?.seasons ? groupSeasons(item.seasons, episodes, downloads) : []}
    {#if groups.length && narrow.on}<div class="colbar"><button class="btn small" onclick={() => (optioning = true)}><Icon name="gear" size={14} />{t('detail.columns')}</button></div>{/if}
    {#each groups as g (g.number)}
      <Guard>
      <section class="season">
        <div class="season-head">
          <span class="lead">
            <button class="mark" aria-pressed={g.monitored} disabled={busy} aria-label={t(g.monitored ? 'detail.unmonitorOf' : 'detail.monitorOf', { name: seasonLabel(g.number) })} onclick={() => change(monitorSeason(instance.id, { ...item!, seasons: item!.seasons ?? [] }, g.number, !g.monitored))}><Icon name={g.monitored ? 'bookmark' : 'unmonitored'} size={24} /></button>
            <span class="sname">{seasonLabel(g.number)}</span> <span class="count"><Popover title={t('detail.seasonInfo')}>
              {#snippet trigger()}<span class="badge tone {g.tone}">{g.summary}</span>{/snippet}
              <dl>
                <dt>{t('detail.total')}</dt><dd>{g.episodes.length}</dd>
                <dt>{t('wanted.monitored')}</dt><dd>{g.episodes.filter((e) => e.monitored).length}</dd>
                <dt>{t('detail.withFiles')}</dt><dd>{g.episodes.filter((e) => e.hasFile).length}</dd>
                <dt>{t('detail.onDisk')}</dt><dd>{sizeText(g.size)}</dd>
              </dl>
            </Popover></span>{#if g.size}<span class="dim size">{sizeText(g.size)}</span>{/if}
          </span>
          <button class="btn ghost toggle" aria-expanded={open.includes(g.number)} aria-label={seasonLabel(g.number)} onclick={() => toggle(g.number)}><Icon name={open.includes(g.number) ? 'collapse' : 'unfold'} size={24} /></button>
          <span class="icons">
            <button class="icon" disabled={busy} title={t('add.search')} aria-label={t('detail.searchOf', { name: seasonLabel(g.number) })} onclick={() => search({ kind: 'season', season: g.number }, t('detail.searchOf', { name: seasonLabel(g.number) }))}><Icon name="search" size={24} /></button>
            <button class="icon" title={t('detail.interactive')} aria-label={t('wanted.interactiveOf', { title: seasonLabel(g.number) })} onclick={() => interactive({ kind: 'season', seriesId: id, season: g.number }, seasonLabel(g.number))}><Icon name="user" size={24} /></button>
            <button class="icon" disabled={busy || !g.size} title={t('detail.previewRename')} aria-label={t('detail.previewRenameOf', { name: seasonLabel(g.number) })} onclick={() => dialog('rename', g.number)}><Icon name="sitemap" size={24} /></button>
            <button class="icon" disabled={busy || !g.size} title={t('detail.manageEpisodes')} aria-label={t('detail.manageFilesOf', { name: seasonLabel(g.number) })} onclick={() => dialog('files', g.number)}><Icon name="file" size={24} /></button>
            <button class="icon" title={t('detail.history')} aria-label={t('detail.historyOfSeason', { name: seasonLabel(g.number) })} onclick={() => dialog('history', g.number)}><Icon name="history" size={24} /></button>
          </span>
        </div>
        {#if open.includes(g.number)}
          {#if g.episodes.length === 0}
            <p class="none">{t('detail.noEpisodes')}</p>
          {:else}
          <table class="list episodes">
            <thead>
              <tr>
                <th class="flag" aria-label={t('wanted.monitored')}></th>
                <th class="num">#<Icon name="sortDown" size={14} /></th>
                <th>{t('lib.col.title')}</th>
                <th class="date">{t('wanted.airDate')}</th>
                {#each columns as k (k)}<th>{episodeColumns.find((c) => c.key === k)?.label}</th>{/each}
                <th class="state">{t('lib.col.status')}</th>
                <OptionsHead onoptions={() => (optioning = true)} />
              </tr>
            </thead>
            <tbody>
              {#each g.episodes as e (e.id)}
                {@const spoken = `${seasonLabel(g.number)} ${t('detail.episodeN', { n: e.episodeNumber })}`}
                {@const st = episodeState(e, now, downloads.get(episodeCode(e.seasonNumber, e.episodeNumber)))}
                <tr class="episode" class:target={e.id === episode} aria-current={e.id === episode ? 'true' : undefined} use:reveal={e.id === episode}>
                  <td class="flag"><button class="mark" aria-pressed={e.monitored} disabled={busy} aria-label={t(e.monitored ? 'detail.unmonitorOf' : 'detail.monitorOf', { name: spoken })} onclick={(ev) => markEpisode(e, g.episodes.map((x) => x.id), ev.shiftKey)}><Icon name={e.monitored ? 'bookmark' : 'unmonitored'} size={12} /></button></td>
                  <td class="num">{e.episodeNumber}</td>
                  <td class="etitle"><button class="link" onclick={() => ((shown = e.id), (showEpisode = true))}>{e.title}</button>{#if episodeMarker(e)} <span class="badge info">{episodeMarker(e)}</span>{/if}</td>
                  <td class="date" title={e.airDateUtc ? when(e.airDateUtc) : undefined}>{dateText(e.airDateUtc ?? '')}</td>
                  {#each columns as k (k)}
                    {@const label = episodeColumns.find((c) => c.key === k)?.label}
                    {@const text = episodeCell(k, e)}
                    <td class="cell" class:long={k === 'path' || k === 'relativePath'} data-label={label}>{#if text}{#if k === 'score'}<ScoreCell score={e.episodeFile?.customFormatScore ?? 0} formats={formatRows(e.episodeFile?.customFormats, scores)} />{:else}{text}{/if}{/if}</td>
                  {/each}
                  <td class="state">{#if st.kind === 'downloaded'}<span class="badge" class:err={!e.monitored}>{st.label}</span>{:else}<span title={st.label}><Icon name={stateIcons[st.kind]} size={14} /></span><span class="sr">{st.label}</span>{#if st.kind === 'downloading'} {Math.round(st.progress ?? 0)}%{/if}{/if}</td>
                  <td class="acts">
                    <button class="btn small ghost" disabled={busy} title={t('add.search')} aria-label={t('detail.searchOf', { name: spoken })} onclick={() => search({ kind: 'episode', id: e.id }, t('detail.searchOf', { name: spoken }))}><Icon name="search" size={12} /></button>
                    <button class="btn small ghost" title={t('detail.interactive')} aria-label={t('wanted.interactiveOf', { title: spoken })} onclick={() => interactive({ kind: 'episode', id: e.id }, `${episodeCode(e.seasonNumber, e.episodeNumber)} - ${e.title}`)}><Icon name="user" size={12} /></button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
          {/if}
          <button class="fold" title={t('detail.hideEpisodes')} aria-label={t('detail.hideEpisodes')} onclick={() => toggle(g.number)}><Icon name="collapse" size={20} /></button>
        {/if}
      </section>
      </Guard>
    {/each}
    </Guard>
  {/if}
</div>

{#snippet fact(label: string, value?: string)}
  {#if value}<div><dt>{label}</dt><dd>{value}</dd></div>{/if}
{/snippet}

{#snippet tagged(icon: ComponentProps<typeof Icon>['name'], label: string, value?: string)}
  {#if value}<li title={label}><Icon name={icon} size={17} /><span class="sr">{label}:</span>{value}</li>{/if}
{/snippet}

{#snippet heart()}<span class="heart"><Icon name="heart" size={20} /></span>{seriesRating(item!.ratings as { value?: number })}{/snippet}

{#snippet voted(votes: number, trigger: Snippet)}
  <Popover {trigger}>{t('detail.votes', { votes })}</Popover>
{/snippet}

{#snippet linkPop(named: boolean)}
  <Popover label={t('detail.links')} title={t('detail.links')}>
    {#snippet trigger()}<Icon name="link" size={named ? 17 : 20} />{#if named}{t('detail.links')}{/if}{/snippet}
    {#each links as l (l.name)}<a class="badge info" href={l.url} target="_blank" rel="noopener noreferrer">{l.name}</a>{/each}
  </Popover>
{/snippet}

{#snippet faces(list: Person[])}
  <ul class="people">
    {#each list as c, i (i)}{@const known = c.tmdbId && personList(importLists, c.tmdbId)}<li>
      <div class="face">
        <Poster src={c.photo} title={c.name} caption ratio="162 / 238" />
        {#if c.tmdbId}
          <button class="mark" aria-pressed={!!known} title={t(known ? 'detail.monitoredClick' : 'detail.unmonitoredClick')} aria-label="{c.name}: {t(known ? 'detail.monitoredClick' : 'detail.unmonitoredClick')}" onclick={() => follow(c)}><Icon name={known ? 'bookmark' : 'unmonitored'} size={20} /></button>
          <span class="profile"><Popover label="{t('detail.links')}: {c.name}" title={t('detail.links')}>{#snippet trigger()}<Icon name="link" size={12} />{/snippet}{@const l = personLink(c.tmdbId)}<a class="badge info" href={l.url} target="_blank" rel="noopener noreferrer">{l.name}</a></Popover></span>
        {/if}
      </div>
      <strong>{c.name}</strong><span>{c.role}</span></li>{/each}
  </ul>
{/snippet}

{#if type === 'radarr'}<ProviderArea bind:this={listDialog} bind:items={importLists} {instance} area="importlist" label={t('section.importlist')} bare />{/if}

<FieldPicker bind:open={optioning} title={t('library.tableOptions')} options={episodeColumns} value={columns} onchange={setColumns} />

<RenameDialog bind:open={renaming} {type} instance={instance.id} {id} season={scope} title={scopeTitle} onrenamed={load} />
<ImportDialog bind:open={showFiles} {instance} item={id} season={scope} title={scope === undefined ? item?.title : seasonLabel(scope)} ondone={load} />
{#if type === 'radarr'}<MovieFileDialog bind:open={editingFile} instance={instance.id} file={movieFiles.find((f) => f.id === fileEdit)} onsaved={load} />{/if}
<HistoryDialog bind:open={showHistory} {type} instance={instance.id} {id} season={scope} {episodes} />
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
  oninteractive={() => current && interactive({ kind: 'episode', id: current.id }, `${episodeCode(current.seasonNumber, current.episodeNumber)} - ${current.title}`)}
/>
<MonitoringDialog bind:open={monitoring} instance={instance.id} {id} title={item?.title ?? ''} onsaved={load} />

<ConfirmDialog bind:open={editing} title={t('collection.editOf', { title: item?.title ?? '' })} label={t('files.save')} plain onconfirm={save} ondelete={() => ((editing = false), askDelete())}>
  <div class="field"><label class="check"><input type="checkbox" bind:checked={form.monitored} />{t('wanted.monitored')}</label><small class="dim">{t(`detail.monitoredHelp.${type}`)}</small></div>
  {#if type === 'sonarr'}
    <div class="field">
      <span><label for="edit-new">{t('lib.col.monitorNew')}</label> <Explain topic="monitorNew" /></span>
      <select id="edit-new" class="input" bind:value={form.monitorNew}>
        {#each newItems as m (m)}<option value={m}>{t(`list.monitorNewItems.${m}`)}</option>{/each}
      </select>
      <small class="dim">{t('detail.monitorNewHelp')}</small>
    </div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={form.seasonFolder} />{t('detail.useSeasonFolder')}</label><small class="dim">{t('detail.useSeasonFolderHelp')}</small></div>
  {:else}
    <div class="field">
      <span><label for="edit-availability">{t('lib.col.minAvailability')}</label> <Explain topic="availability" /></span>
      <select id="edit-availability" class="input" bind:value={form.availability}>
        {#each availabilities as a (a)}<option value={a}>{stateText(a)}</option>{/each}
      </select>
    </div>
  {/if}
  <label class="field">
    <span>{t('lib.col.profile')}</span>
    <select class="input" bind:value={form.profile}>
      {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
    </select>
  </label>
  {#if type === 'sonarr'}
    <label class="field">
      <span>{t('lib.col.type')}</span>
      <select class="input" bind:value={form.seriesType}>
        {#each seriesTypes as s (s)}<option value={s}>{typeLabel(s)}</option>{/each}
      </select>
      <small class="dim">{t('detail.seriesTypeHelp')}</small>
    </label>
  {/if}
  <div class="field"><label for="edit-path">{t('lib.col.path')}</label><PathInput {base} id="edit-path" bind:value={form.path} onroot={() => (rooting = true)} /></div>
  {#if item && pathChanged(item, form)}
    <div class="field"><label class="check"><input type="checkbox" bind:checked={moveFiles} />{t('detail.moveFiles')}</label></div>
  {/if}
  <div class="field"><span>{t('lib.col.tags')}</span><TagInput {base} bind:tags bind:value={form.tags} /></div>
</ConfirmDialog>

{#if item}<RootFolderDialog bind:open={rooting} {base} {type} {id} root={item.rootFolderPath ?? ''} onpick={(path) => (form.path = path)} />{/if}

<ConfirmDialog bind:open={deletingFile} title={t('detail.deleteFileAsk')} label={t('detail.deleteFile')} danger onconfirm={removeFile}>
  <p>{t('detail.deleteFileHint', { title: item?.title ?? '' })}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={deleting} title={t('detail.deleteAsk', { title: item?.title ?? '' })} label={t('common.delete')} cancel={t('common.close')} danger onconfirm={remove}>
  <p class="where"><Icon name="folder" size={14} />{item?.path ?? ''}</p>
  <div class="field"><label class="check"><input type="checkbox" bind:checked={exclusion} />{t('detail.exclusion')}</label><small class="dim">{t(`detail.exclusionHelp.${type}`, { appName: instance.name })}</small></div>
  <div class="field"><label class="check"><input type="checkbox" bind:checked={deleteFiles} />{t(`detail.deleteFolder.${type}`)}</label><small class="dim">{t(`detail.deleteFolderHelp.${type}`)}</small></div>
  {#if deleteFiles}<p class="warned">{t(`detail.folderGone.${type}`, { path: item?.path ?? '' })}{#if total} ({sizeText(total)}){/if}</p>{/if}
</ConfirmDialog>

<style>
  .hero {
    --radius-lg: 0;
    margin: calc(var(--pad) * -1) calc((var(--pad) + var(--safe-right)) * -1) 0 calc((var(--pad) + var(--safe-left)) * -1);
    color: var(--hero-txt);
  }

  .hero :global(.content) {
    padding: 30px;
  }

  .head {
    position: relative;
    display: flex;
    gap: 35px;
    min-height: 365px;
  }

  .cover {
    flex: none;
    width: 250px;
  }

  .titles {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .titles h2 {
    display: flex;
    align-items: center;
    gap: 24px;
    margin: 0 0 8px;
    padding: 0 85px 0 7px;
    font-size: 50px;
    font-weight: 300;
    line-height: 50px;
    overflow-wrap: anywhere;
  }

  .alt {
    margin-left: -4px;
    font-size: 20px;
    line-height: 1.4;
  }

  .alt ul {
    margin: 0;
    padding-left: 20px;
  }

  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px 15px;
    margin-bottom: 14px;
    font-size: 20px;
    font-weight: 300;
    line-height: 24px;
  }

  .line small {
    font-size: 14px;
  }

  .rating {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .heart {
    display: inline-flex;
    color: var(--heart);
  }

  .cert {
    padding: 0 5px;
    border: 1px solid currentColor;
    border-radius: 5px;
  }

  .labels {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin: 0 0 15px;
    padding: 0;
    list-style: none;
  }

  .labels li {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 2px 7px;
    border-radius: 2px;
    background: var(--label);
    color: var(--label-txt);
    font-size: 17px;
    font-weight: 300;
    line-height: 22px;
    overflow-wrap: anywhere;
  }

  .labels li > :global(svg) {
    flex: none;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 14px 24px;
    margin: 0 0 15px;
  }

  .facts dt {
    color: var(--dim);
    font-size: 10px;
    line-height: 11px;
  }

  .facts dd {
    margin: 0;
    font-size: 17px;
    font-weight: 300;
    line-height: 20px;
    overflow-wrap: anywhere;
  }

  .state.downloading,
  .state.complete,
  .state.missing,
  .state.unmonitored,
  .state.running {
    padding-left: 2px;
    border-left: 4px solid var(--acc);
  }

  .state.downloading {
    border-color: var(--dl);
  }

  .state.complete {
    border-color: var(--ok);
  }

  .state.missing {
    border-color: var(--err);
  }

  .state.unmonitored {
    border-color: var(--warn);
  }

  .overview {
    margin: 0;
    padding-right: 30px;
    font-size: 15px;
    line-height: 23px;
    text-wrap: balance;
  }

  .source {
    margin: auto 0 0;
    color: var(--dim);
    text-align: right;
  }

  .steps {
    position: absolute;
    top: 0;
    right: 2px;
    display: flex;
    gap: 7px;
  }

  .steps a {
    display: inline-flex;
    color: inherit;
  }

  .steps a:hover,
  .mark:hover,
  .icon:hover,
  .toggle:hover,
  .fold:hover {
    color: var(--app);
  }

  .mark,
  .icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
  }

  .icon {
    width: 30px;
    height: 37px;
  }

  .icon:disabled,
  .mark:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .block h3 {
    margin: 0 0 21px;
    padding-bottom: 5px;
    border-bottom: 1px solid var(--line3);
    font-size: 21px;
    font-weight: 400;
    line-height: 27px;
  }

  .block h3:not(:first-child) {
    margin-top: 20px;
  }

  .boxed {
    margin: 0 0 20px;
    padding: 10px 28px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--card);
    line-height: 21px;
  }

  .where {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 0 20px;
    overflow-wrap: anywhere;
  }

  .warned {
    margin: 20px 0 0;
    color: var(--err);
  }

  .season {
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--card);
  }

  .season-head {
    position: relative;
    isolation: isolate;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 10px;
    min-height: 67px;
    padding: 10px 14px;
  }

  .lead,
  .icons {
    display: flex;
    align-items: center;
    gap: 11px;
  }

  .icons {
    gap: 6px;
    position: relative;
    justify-self: end;
  }

  .season-head .mark {
    position: relative;
    z-index: 1;
  }

  .sname {
    font-size: 24px;
    line-height: 28px;
  }

  .season-head .badge {
    margin: 0;
    padding: 2px 7px;
    font-size: 14px;
    font-weight: 700;
    line-height: 16px;
  }

  .toggle {
    width: 30px;
    min-height: 30px;
    padding: 0;
  }

  .toggle::after {
    position: absolute;
    inset: 0;
    content: '';
  }

  .count {
    position: relative;
    z-index: 1;
  }

  .source a {
    color: inherit;
    text-decoration: none;
  }

  .source a:hover {
    text-decoration: underline;
  }

  .face {
    position: relative;
  }

  .face .mark {
    position: absolute;
    top: 0;
    left: 0;
    width: 32px;
    height: 44px;
    color: var(--controls-txt);
    filter: drop-shadow(0 0 2px var(--shade-strong));
  }

  .profile {
    position: absolute;
    bottom: 10px;
    left: 10px;
    padding: 3px 5px;
    border-radius: 4px;
    background: var(--controls);
    color: var(--controls-txt);
  }

  @media (hover: hover) {
    .profile {
      opacity: 0;
      transition: opacity var(--dur) var(--ease);
    }

    .face:hover .profile,
    .profile:focus-within {
      opacity: 1;
    }
  }

  .fold {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    padding: 10px 15px;
    border: 0;
    border-top: 1px solid var(--line);
    border-radius: 0 0 4px 4px;
    background: var(--cover);
    color: inherit;
    cursor: pointer;
  }

  .episodes {
    table-layout: fixed;
    border-top: 1px solid var(--line);
  }

  .flag {
    width: 42px;
  }

  .num {
    width: 65px;
  }

  .date {
    width: 180px;
  }

  .state {
    width: 100px;
  }

  td.state {
    text-align: center;
  }

  .acts,
  .episodes :global(th.end) {
    width: 70px;
  }
  .hero :global(.backdrop::after) {
    background: var(--hero-shade);
  }

  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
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

  .path {
    overflow-wrap: anywhere;
  }

  .row-actions {
    white-space: nowrap;
  }

  .plain,
  .people {
    display: flex;
    gap: 10px;
    margin: 0;
    padding: 0 0 10px;
    overflow-x: auto;
    list-style: none;
  }

  .people li {
    display: flex;
    flex: none;
    flex-direction: column;
    width: 162px;
    overflow: hidden;
    border-radius: 5px;
    background: var(--card);
    font-size: 12px;
    line-height: 18px;
    text-align: center;
  }

  .people strong,
  .people span {
    padding: 0 5px;
    overflow: hidden;
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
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

  .none {
    margin: 0;
    padding: var(--s3);
    border-top: 1px solid var(--line2);
    color: var(--dim);
  }

  .episode.target {
    border-radius: var(--radius);
    outline: 2px solid var(--acc);
    outline-offset: -2px;
  }

  .episode:last-child {
    border-bottom: 0;
  }

  @media (max-width: 768px) {
    .head {
      flex-wrap: wrap;
      gap: var(--s3);
      min-height: 0;
    }

    .hero :global(.content) {
      padding: var(--s4);
    }

    .titles h2 {
      font-size: 26px;
      line-height: 32px;
    }

    .overview {
      padding: 0;
    }

    .cover {
      display: none;
    }

    .line,
    .labels li {
      font-size: var(--fs);
    }

    .season-head {
      grid-template-columns: 1fr auto;
    }

    .season-head .icons {
      grid-column: 1 / -1;
      justify-self: stretch;
      justify-content: space-between;
    }

    .icon {
      min-width: var(--tap);
      min-height: var(--tap);
    }
  }

  .etitle {
    overflow-wrap: anywhere;
  }

  @media (max-width: 768px) {
    .cell::before {
      content: attr(data-label) ': ';
    }
  }
</style>
