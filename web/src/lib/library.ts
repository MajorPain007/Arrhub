import type { Call } from './activity.ts';
import { coverUrl, coverVersions } from './detail.ts';
import { dateText, sizeText } from './format.ts';
import { command, type ArrType } from './wanted.ts';
import { t, type Key } from './i18n.ts';

export type LibItem = {
  id: number;
  title: string;
  year: number;
  status: string;
  monitored: boolean;
  added: string;
  size: number;
  profileId: number;
  tagIds: number[];
  missing: boolean;
  info: string;
  episodes: number;
  files: number;
  overview: string;
  maker: string;
  seasons: number;
  banner: boolean;
  logo: boolean;
  versions: Record<string, string>;
  next: string;
  previous: string;
  path: string;
  language: string;
  certification: string;
  genres: string;
  runtime: number;
  groups: string;
  seriesType: string;
  seasonFolder: boolean;
  monitorNew: string;
  scene: boolean;
  latestSeason: number;
  total: number;
  rating: number;
  collection: string;
  inCinemas: string;
  digital: string;
  physical: string;
  minAvailability: string;
  originalTitle: string;
  popularity: number;
  tmdb: number;
  imdb: number;
  tomato: number;
  trakt: number;
  cutoffUnmet: boolean;
  available: boolean;
};

export type Named = { id: number; name: string };
export type Tag = { id: number; label: string };

type RawItem = {
  id: number;
  title: string;
  year: number;
  status: string;
  monitored: boolean;
  added: string;
  qualityProfileId: number;
  tags: number[];
  images?: { coverType: string; url?: string }[];
  nextAiring?: string;
  previousAiring?: string;
  path?: string;
  originalLanguage?: { name?: string };
  certification?: string;
  genres?: string[];
  runtime?: number;
  seriesType?: string;
  seasonFolder?: boolean;
  monitorNewItems?: string;
  useSceneNumbering?: boolean;
  seasons?: { seasonNumber: number }[];
  ratings?: { value?: number; tmdb?: { value?: number }; imdb?: { value?: number }; rottenTomatoes?: { value?: number }; trakt?: { value?: number } };
  collection?: { title?: string };
  inCinemas?: string;
  digitalRelease?: string;
  physicalRelease?: string;
  minimumAvailability?: string;
  originalTitle?: string;
  popularity?: number;
  isAvailable?: boolean;
  overview?: string;
  network?: string;
  studio?: string;
  statistics?: { sizeOnDisk?: number; episodeCount?: number; episodeFileCount?: number; seasonCount?: number; totalEpisodeCount?: number; releaseGroups?: string[] };
  sizeOnDisk?: number;
  hasFile?: boolean;
  movieFile?: { quality?: { quality?: { name?: string } }; releaseGroup?: string; qualityCutoffNotMet?: boolean };
};

export type Extra = '' | 'wanted' | 'cutoff' | 'downloaded';
export type Filter = { query: string; monitored: 'all' | 'yes' | 'no'; missing: boolean; status: string; profile: number; tag: number; extra: Extra };
export type SortKey = string;
export type SortContext = { profiles: Map<number, string>; tags: Map<number, string> };

const sortKeys: Record<ArrType, string[]> = {
  sonarr: ['monitored', 'title', 'network', 'language', 'profile', 'next', 'previous', 'added', 'seasons', 'episodes', 'count', 'latest', 'path', 'size', 'tags', 'rating', 'year'],
  radarr: ['monitored', 'title', 'studio', 'profile', 'added', 'year', 'inCinemas', 'digital', 'physical', 'tmdb', 'imdb', 'tomato', 'trakt', 'popularity', 'path', 'size', 'certification', 'originalTitle', 'language', 'runtime', 'minAvailability', 'collection', 'tags'],
};

const columnOnly: Record<ArrType, string[]> = {
  sonarr: ['certification', 'type', 'genres', 'groups', 'monitorNew', 'folder', 'scene'],
  radarr: ['genres', 'groups', 'release'],
};

export const columnLabel = (key: string): string => t(`lib.col.${key}` as Key);

export const sortOptions = (type: ArrType): { key: SortKey; label: string }[] => sortKeys[type].map((key) => ({ key, label: columnLabel(key) }));

export const sortStoreKey = (type: ArrType) => `arrhub.library.sort.${type}`;

export function storedSort(type: ArrType, raw: string | null): { key: SortKey; direction: 'asc' | 'desc' } {
  try {
    const v = JSON.parse(raw ?? 'null');
    if (v && (sortKeys[type].includes(v.key) || columnOnly[type].includes(v.key)) && (v.direction === 'asc' || v.direction === 'desc')) return { key: v.key, direction: v.direction };
  } catch {}
  return { key: 'title', direction: 'asc' };
}

export const updateAllCall = (type: ArrType, instance: string): Call => command(instance, { name: type === 'sonarr' ? 'RefreshSeries' : 'RefreshMovie' });

export const refreshCall = (type: ArrType, instance: string, id: number): Call => command(instance, type === 'sonarr' ? { name: 'RefreshSeries', seriesId: id } : { name: 'RefreshMovie', movieIds: [id] });

export const rssSyncCall = (instance: string): Call => command(instance, { name: 'RssSync' });

export const noFilter: Filter = { query: '', monitored: 'all', missing: false, status: '', profile: 0, tag: 0, extra: '' };

export function libraryUrls(type: ArrType, instance: string) {
  const base = `/api/i/${encodeURIComponent(instance)}/api/v3`;
  return { items: `${base}/${type === 'sonarr' ? 'series' : 'movie'}`, profiles: `${base}/qualityprofile`, tags: `${base}/tag` };
}

const overviewLimit = 400;


const hasImage = (r: RawItem, kind: string): boolean => !!r.images?.some((x) => x.coverType === kind);

export function libraryItems(type: ArrType, raw: RawItem[]): LibItem[] {
  return raw.map((r) => {
    const s = r.statistics ?? {};
    const have = s.episodeFileCount ?? 0;
    const all = s.episodeCount ?? 0;
    const base = {
      id: r.id,
      title: r.title ?? '',
      year: r.year ?? 0,
      status: r.status ?? '',
      monitored: !!r.monitored,
      added: r.added ?? '',
      profileId: r.qualityProfileId ?? 0,
      tagIds: r.tags ?? [],
      overview: (r.overview ?? '').slice(0, overviewLimit),
      banner: hasImage(r, 'banner'),
      logo: hasImage(r, 'clearlogo'),
      versions: coverVersions(r.images),
      next: r.nextAiring ?? '',
      previous: r.previousAiring ?? '',
      path: r.path ?? '',
      language: r.originalLanguage?.name ?? '',
      certification: r.certification ?? '',
      genres: (r.genres ?? []).join(', '),
      runtime: r.runtime ?? 0,
      seriesType: r.seriesType ?? '',
      seasonFolder: !!r.seasonFolder,
      monitorNew: r.monitorNewItems ?? '',
      scene: !!r.useSceneNumbering,
      latestSeason: Math.max(0, ...(r.seasons ?? []).map((x) => x.seasonNumber)),
      total: s.totalEpisodeCount ?? all,
      rating: r.ratings?.value ?? 0,
      collection: r.collection?.title ?? '',
      inCinemas: r.inCinemas ?? '',
      digital: r.digitalRelease ?? '',
      physical: r.physicalRelease ?? '',
      minAvailability: r.minimumAvailability ?? '',
      originalTitle: r.originalTitle ?? '',
      popularity: r.popularity ?? 0,
      tmdb: r.ratings?.tmdb?.value ?? 0,
      imdb: r.ratings?.imdb?.value ?? 0,
      tomato: r.ratings?.rottenTomatoes?.value ?? 0,
      trakt: r.ratings?.trakt?.value ?? 0,
      cutoffUnmet: !!r.movieFile?.qualityCutoffNotMet,
      available: !!r.isAvailable,
    };
    if (type === 'radarr') {
      return { ...base, groups: r.movieFile?.releaseGroup ?? '', size: r.sizeOnDisk ?? 0, episodes: 0, seasons: 0, maker: r.studio ?? '', files: r.hasFile ? 1 : 0, missing: !r.hasFile && r.status === 'released', info: r.hasFile ? (r.movieFile?.quality?.quality?.name ?? t('lib.file')) : t('calendar.status.missing') };
    }
    return { ...base, groups: (s.releaseGroups ?? []).join(', '), size: s.sizeOnDisk ?? 0, seasons: s.seasonCount ?? 0, maker: r.network ?? '', episodes: all, files: have, missing: have < all, info: `${have}/${all}` };
  });
}

export function filterItems(items: LibItem[], f: Filter): LibItem[] {
  const q = f.query.trim().toLowerCase();
  return items.filter(
    (i) =>
      (!q || i.title.toLowerCase().includes(q)) &&
      (f.monitored === 'all' || i.monitored === (f.monitored === 'yes')) &&
      (!f.missing || i.missing) &&
      (!f.status || i.status === f.status) &&
      (!f.profile || i.profileId === f.profile) &&
      (!f.tag || i.tagIds.includes(f.tag)) &&
      extraMatches(i, f.extra),
  );
}

function extraMatches(i: LibItem, extra: Extra): boolean {
  if (extra === 'wanted') return i.monitored && i.files === 0 && i.available;
  if (extra === 'cutoff') return i.files > 0 && i.cutoffUnmet;
  if (extra === 'downloaded') return i.files > 0;
  return true;
}

export type QuickFilter = { key: string; label: string; conditions: Pick<Filter, 'monitored' | 'missing' | 'status' | 'extra'> };

const quick = (key: string, label: Key, c: Partial<QuickFilter['conditions']> = {}): QuickFilter => ({ key, label: t(label), conditions: { monitored: 'all', missing: false, status: '', extra: '', ...c } });

export const quickFilters = (type: ArrType): QuickFilter[] => [
  quick('all', 'lib.quick.all'),
  quick('monitored', 'lib.quick.monitored', { monitored: 'yes' }),
  quick('unmonitored', 'lib.quick.unmonitored', { monitored: 'no' }),
  ...(type === 'sonarr'
    ? [quick('continuing', 'lib.quick.continuing', { status: 'continuing' }), quick('ended', 'lib.quick.ended', { status: 'ended' }), quick('missing', 'lib.quick.missingEpisodes', { missing: true })]
    : [quick('missing', 'calendar.status.missing', { missing: true }), quick('wanted', 'lib.quick.wanted', { extra: 'wanted' }), quick('cutoff', 'lib.quick.cutoff', { extra: 'cutoff' }), quick('downloaded', 'calendar.status.downloaded', { extra: 'downloaded' })]),
];

const text = new Intl.Collator(undefined, { sensitivity: 'base' }).compare;
const dateKeys = ['added', 'next', 'previous', 'inCinemas', 'digital', 'physical'];
const itemDate = (i: LibItem, key: string): string => (key === 'added' ? i.added : key === 'next' ? i.next : key === 'previous' ? i.previous : key === 'inCinemas' ? i.inCinemas : key === 'digital' ? i.digital : i.physical);
const textKeys: Record<string, (i: LibItem) => string> = {
  title: (i) => i.title,
  network: (i) => i.maker,
  studio: (i) => i.maker,
  language: (i) => i.language,
  path: (i) => i.path,
  certification: (i) => i.certification,
  originalTitle: (i) => i.originalTitle,
  minAvailability: (i) => i.minAvailability,
  collection: (i) => i.collection,
  type: (i) => i.seriesType,
  genres: (i) => i.genres,
  groups: (i) => i.groups,
  release: (i) => i.status,
  monitorNew: (i) => i.monitorNew,
};
const numberKeys: Record<string, (i: LibItem) => number> = {
  seasons: (i) => i.seasons,
  episodes: (i) => (i.episodes ? i.files / i.episodes : 0),
  count: (i) => i.total,
  latest: (i) => i.latestSeason,
  size: (i) => i.size,
  rating: (i) => i.rating,
  year: (i) => i.year,
  tmdb: (i) => i.tmdb,
  imdb: (i) => i.imdb,
  tomato: (i) => i.tomato,
  trakt: (i) => i.trakt,
  popularity: (i) => i.popularity,
  runtime: (i) => i.runtime,
  tags: (i) => i.tagIds.length,
  profile: (i) => i.profileId,
  folder: (i) => Number(i.seasonFolder),
  scene: (i) => Number(i.scene),
};

export function sortItems(items: LibItem[], key: SortKey, direction: 'asc' | 'desc', ctx?: SortContext): LibItem[] {
  const sign = direction === 'asc' ? 1 : -1;
  if (dateKeys.includes(key)) {
    const by = (a: LibItem, b: LibItem) => {
      const x = itemDate(a, key);
      const y = itemDate(b, key);
      if (!x || !y) return x === y ? 0 : x ? -1 : 1;
      return sign * (x < y ? -1 : x > y ? 1 : 0);
    };
    return [...items].sort((a, b) => by(a, b) || a.id - b.id);
  }
  let compare: (a: LibItem, b: LibItem) => number;
  if (key === 'monitored') compare = (a, b) => Number(a.monitored) - Number(b.monitored) || text(a.status, b.status);
  else if (key === 'profile' && ctx) compare = (a, b) => text(ctx.profiles.get(a.profileId) ?? '', ctx.profiles.get(b.profileId) ?? '');
  else if (key === 'tags' && ctx) compare = (a, b) => text(tagText(a, ctx), tagText(b, ctx)) || a.tagIds.length - b.tagIds.length;
  else if (textKeys[key]) compare = (a, b) => text(textKeys[key](a), textKeys[key](b));
  else {
    const get = numberKeys[key] ?? numberKeys.size;
    compare = (a, b) => get(a) - get(b);
  }
  return [...items].sort((a, b) => sign * compare(a, b) || a.id - b.id);
}

const tagText = (i: LibItem, ctx: SortContext): string => i.tagIds.map((t) => ctx.tags.get(t) ?? '').join(', ');

export const libraryOrder = (raw: { id: number; title: string }[]): number[] => [...raw].sort((a, b) => text(a.title, b.title) || a.id - b.id).map((r) => r.id);

export const orders = new Map<string, number[]>();

export async function orderFor(instance: string, id: number, list: () => Promise<{ id: number; title: string }[]>): Promise<number[]> {
  const kept = orders.get(instance);
  if (kept?.includes(id)) return kept;
  const order = libraryOrder(await list());
  orders.set(instance, order);
  return order;
}

const total = (items: LibItem[], pick: (i: LibItem) => number) => items.reduce((n, i) => n + pick(i), 0);

export const libraryStats = (items: LibItem[]) => ({
  titles: items.length,
  episodes: total(items, (i) => i.episodes),
  files: total(items, (i) => i.files),
  size: total(items, (i) => i.size),
  ended: total(items, (i) => Number(i.status === 'ended')),
  continuing: total(items, (i) => Number(i.status === 'continuing')),
  monitored: total(items, (i) => Number(i.monitored)),
  unmonitored: total(items, (i) => Number(!i.monitored)),
});

export function statsText(type: ArrType, s: ReturnType<typeof libraryStats>): string {
  const tail = [t('lib.stats.monitored', { count: s.monitored }), t('lib.stats.unmonitored', { count: s.unmonitored })];
  if (type === 'radarr') return [t('lib.stats.movies', { count: s.titles }), t('lib.stats.movieFiles', { count: s.files }), ...tail, sizeText(s.size)].join(' · ');
  return [t('lib.stats.series', { count: s.titles }), t('lib.stats.ended', { count: s.ended }), t('lib.stats.continuing', { count: s.continuing }), ...tail, t('lib.stats.episodes', { count: s.episodes }), t('lib.stats.files', { count: s.files }), sizeText(s.size)].join(' · ');
}

export function statsColumns(type: ArrType, s: ReturnType<typeof libraryStats>): { label: string; value: string }[][] {
  const count = (key: 'series' | 'ended' | 'continuing' | 'monitored' | 'unmonitored' | 'episodes' | 'files' | 'movies' | 'movieFiles', n: number) => ({ label: t(`lib.count.${key}`), value: String(n) });
  const watched = [count('monitored', s.monitored), count('unmonitored', s.unmonitored)];
  const size = [{ label: t('lib.count.size'), value: sizeText(s.size) }];
  if (type === 'radarr') return [[count('movies', s.titles), count('movieFiles', s.files)], watched, size];
  return [[count('series', s.titles), count('ended', s.ended), count('continuing', s.continuing)], watched, [count('episodes', s.episodes), count('files', s.files)], size];
}

type QueuedRow = { instance: string; seriesId?: number; movieId?: number; episodes?: string[]; status: string };
export type LibDownload = { queued: number; status: string };

export function libraryDownloads(rows: QueuedRow[], instance: string): Map<number, LibDownload> {
  const codes = new Map<number, Set<string>>();
  const out = new Map<number, LibDownload>();
  let loose = 0;
  for (const q of rows) {
    const id = q.seriesId ?? q.movieId;
    if (q.instance !== instance || !id) continue;
    const status = q.status.toLowerCase();
    const hit = out.get(id);
    if (!hit) out.set(id, { queued: 0, status });
    else if (status === 'downloading' && hit.status !== 'downloading') hit.status = status;
    if (q.movieId) {
      out.get(id)!.queued = 1;
      continue;
    }
    const set = codes.get(id) ?? new Set<string>();
    codes.set(id, set);
    if (q.episodes?.length) q.episodes.forEach((c) => set.add(c));
    else set.add(`#${loose++}`);
  }
  for (const [id, set] of codes) out.get(id)!.queued = set.size;
  return out;
}

export function legendOf(type: ArrType): { kind: string; label: string }[] {
  if (type === 'radarr') {
    return [
      { kind: 'complete', label: t('lib.legend.complete') },
      { kind: 'unmonitoredDone', label: t('lib.legend.unmonitoredDone') },
      { kind: 'missing', label: t('lib.legend.missing') },
      { kind: 'unmonitored', label: t('lib.legend.unmonitored') },
      { kind: 'downloading', label: t('lib.queued') },
      { kind: 'unreleased', label: t('lib.unreleased') },
    ];
  }
  return [
    { kind: 'running', label: t('lib.legend.running') },
    { kind: 'complete', label: t('lib.legend.ended') },
    { kind: 'missing', label: t('lib.legend.missingMonitored') },
    { kind: 'unmonitored', label: t('lib.legend.missingUnmonitored') },
    { kind: 'downloading', label: t('lib.legend.downloadingSome') },
  ];
}

export function letterOf(title: string): string {
  const letter = title.trim().normalize('NFD').charAt(0).toUpperCase();
  return letter >= 'A' && letter <= 'Z' ? letter : '#';
}

const letters = ['#', ...Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i))];

export const jumpTargets = (items: LibItem[]): { letter: string; id: number | null }[] =>
  letters.map((letter) => ({ letter, id: items.find((i) => letterOf(i.title) === letter)?.id ?? null }));

export function statuses(items: LibItem[]): string[] {
  return [...new Set(items.map((i) => i.status))].sort();
}

export type SearchList = { instance: string; name: string; type: ArrType; items: LibItem[] };

export async function loadLists(instances: { id: string; type: string; name: string }[], get: (url: string) => Promise<never[]>): Promise<{ lists: SearchList[]; failed: number }> {
  let failed = 0;
  const lists = await Promise.all(
    instances
      .filter((i) => i.type === 'sonarr' || i.type === 'radarr')
      .map(async (i) => {
        const type = i.type as ArrType;
        try {
          return { instance: i.id, name: i.name, type, items: libraryItems(type, await get(libraryUrls(type, i.id).items)) };
        } catch {
          failed++;
          return { instance: i.id, name: i.name, type, items: [] };
        }
      }),
  );
  return { lists, failed };
}

export type AddedStatus = 'loading' | 'ready' | 'unreachable';

export function latestHead(status: AddedStatus, latest?: string): { eyebrow: string; title: string } {
  if (latest) return { eyebrow: t('overview.latest'), title: latest };
  const title = status === 'loading' ? t('common.loading') : status === 'unreachable' ? t('overview.librariesFailed') : t('overview.nothingYet');
  return { eyebrow: t('overview.justAdded'), title };
}

export type BulkChange = {
  monitored?: boolean;
  profile?: number;
  rootFolder?: string;
  moveFiles?: boolean;
  tags?: { mode: 'add' | 'remove' | 'replace'; ids: number[] };
  seriesType?: string;
  seasonFolder?: boolean;
  monitorNew?: string;
  minAvailability?: string;
};

const editorPath = (type: ArrType, instance: string) => `/api/i/${encodeURIComponent(instance)}/api/v3/${type === 'sonarr' ? 'series' : 'movie'}/editor`;

const idsKey = (type: ArrType) => (type === 'sonarr' ? 'seriesIds' : 'movieIds');

export function bulkEditCall(type: ArrType, instance: string, ids: number[], change: BulkChange): Call {
  const body: Record<string, unknown> = { [idsKey(type)]: ids };
  if (change.monitored !== undefined) body.monitored = change.monitored;
  if (change.profile) body.qualityProfileId = change.profile;
  if (change.rootFolder) {
    body.rootFolderPath = change.rootFolder;
    body.moveFiles = change.moveFiles ?? false;
  }
  if (change.tags) {
    body.tags = change.tags.ids;
    body.applyTags = change.tags.mode;
  }
  if (change.seriesType) body.seriesType = change.seriesType;
  if (change.seasonFolder !== undefined) body.seasonFolder = change.seasonFolder;
  if (change.monitorNew) body.monitorNewItems = change.monitorNew;
  if (change.minAvailability) body.minimumAvailability = change.minAvailability;
  return { method: 'PUT', path: editorPath(type, instance), body };
}

export const bulkDeleteCall = (type: ArrType, instance: string, ids: number[], exclusion: boolean): Call => ({
  method: 'DELETE',
  path: editorPath(type, instance),
  body: { [idsKey(type)]: ids, deleteFiles: false, [type === 'sonarr' ? 'addImportListExclusion' : 'addImportExclusion']: exclusion },
});

export const hasChange = (c: BulkChange): boolean =>
  c.monitored !== undefined || !!c.profile || !!c.rootFolder || (!!c.tags && (c.tags.mode === 'replace' || c.tags.ids.length > 0)) || !!c.seriesType || c.seasonFolder !== undefined || !!c.monitorNew || !!c.minAvailability;

export const bulkRefreshCall = (type: ArrType, instance: string, ids: number[]): Call => command(instance, type === 'sonarr' ? { name: 'RefreshSeries', seriesIds: ids } : { name: 'RefreshMovie', movieIds: ids });

export const bulkSearchCalls = (type: ArrType, instance: string, ids: number[]): Call[] => {
  if (ids.length === 0) return [];
  return type === 'sonarr' ? ids.map((id) => command(instance, { name: 'SeriesSearch', seriesId: id })) : [command(instance, { name: 'MoviesSearch', movieIds: ids })];
};

export const bulkRenameCall = (type: ArrType, instance: string, ids: number[]): Call => command(instance, type === 'sonarr' ? { name: 'RenameSeries', seriesIds: ids } : { name: 'RenameMovie', movieIds: ids });

export function bulkRenamePreviewUrls(type: ArrType, instance: string, ids: number[]): string[] {
  const base = `/api/i/${encodeURIComponent(instance)}/api/v3/rename`;
  if (ids.length === 0) return [];
  return type === 'sonarr' ? ids.map((id) => `${base}?seriesId=${id}`) : [`${base}?movieId=${ids.join('&movieId=')}`];
}

export function renameCounts(raw: { seriesId?: number; movieId?: number }[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const r of raw) {
    const id = r.seriesId ?? r.movieId;
    if (id !== undefined) out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

export const bulkMonitoringCall = (instance: string, ids: number[], monitor: string): Call => ({
  method: 'POST',
  path: `/api/i/${encodeURIComponent(instance)}/api/v3/seasonpass`,
  body: { series: ids.map((id) => ({ id })), monitoringOptions: { monitor } },
});

export const refreshLabel = (n: number): string => (n ? t('lib.updateSelected') : t('lib.updateAll'));

export const searchLabel = (n: number): string => (n ? t('lib.searchSelected') : t('lib.searchAll'));

export const bulkEditDefaults = () => ({ moveFiles: false });

export const bulkDeleteDefaults = () => ({ exclusion: false });

export const holdMs = 450;

export const tileRange = { min: 80, max: 320 };

const limitTile = (n: number): number => Math.min(tileRange.max, Math.max(tileRange.min, n));

export const clampTile = (n: number): number => Math.round(limitTile(n));

export function storedTile(raw: string | null, fallback: number): number {
  const n = Number(raw);
  return raw !== null && raw.trim() !== '' && Number.isFinite(n) ? clampTile(n) : fallback;
}

export const wheelTile = (tile: number, deltaY: number, deltaMode: number): number => limitTile(tile * Math.exp((-deltaY * (deltaMode === 1 ? 16 : 1)) / 600));

export const pinchTile = (start: number, startDistance: number, distance: number): number => limitTile((start * distance) / startDistance);

export type View = 'table' | 'grid' | 'overview' | 'fanart' | 'banner' | 'glass' | 'flip' | 'shelf';

export const views = (['table', 'grid', 'overview', 'fanart', 'banner', 'glass', 'flip', 'shelf'] as View[]).map((key) => ({
  key,
  get label() {
    return t(`lib.view.${key}`);
  },
}));

export const storedView = (raw: string | null, fallback: View = 'table'): View => views.find((v) => v.key === raw)?.key ?? fallback;

export const fanartUrl = (instance: string, id: number, version = ''): string => coverUrl(instance, id, 'fanart-360.jpg', version);

export const bannerUrl = (instance: string, id: number, version = ''): string => coverUrl(instance, id, 'banner.jpg', version);

export const logoUrl = (instance: string, id: number, version = ''): string => coverUrl(instance, id, 'clearlogo.png', version);

export const blurUrl = (instance: string, id: number, version = ''): string => coverUrl(instance, id, 'fanart-180.jpg', version);

export const nextOf = (i: LibItem): string => (i.next ? t('lib.nextEpisode', { date: dateText(i.next) }) : '');

export function factsOf(type: ArrType, i: LibItem, profile?: string): string[] {
  const seasons = type === 'sonarr' && i.seasons ? t('lib.seasons', { count: i.seasons }) : '';
  return [i.maker, seasons, i.year ? String(i.year) : '', profile ?? '', i.size ? sizeText(i.size) : ''].filter(Boolean);
}

export const progressOf = (type: ArrType, i: LibItem, queued = 0): string => (type === 'sonarr' ? t('lib.progress', { have: queued ? i.files + ' + ' + queued : i.files, count: i.episodes }) : i.info);
