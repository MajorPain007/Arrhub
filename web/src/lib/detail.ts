import type { Call } from './activity.ts';
import { messageOf } from './api.ts';
import { poll, type Visibility } from './poll.ts';
import { formatRows } from './releases.ts';
import { downloadLabel, type Download } from './facts.ts';
import { command, episodeCode, type ArrType } from './wanted.ts';

export type Target = { kind: 'series' } | { kind: 'season'; season: number } | { kind: 'episode'; id: number } | { kind: 'movie' };

export type Season = { seasonNumber: number; monitored: boolean; statistics?: { episodeFileCount?: number; episodeCount?: number; totalEpisodeCount?: number; sizeOnDisk?: number } };

export type Episode = {
  id: number;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  airDateUtc?: string;
  hasFile: boolean;
  monitored: boolean;
  episodeFileId?: number;
  episodeFile?: EpisodeFile;
  finaleType?: string;
  airDate?: string;
  overview?: string;
  runtime?: number;
  absoluteEpisodeNumber?: number;
};

export type EpisodeFile = {
  path?: string;
  relativePath?: string;
  indexerFlags?: number;
  size?: number;
  quality?: { quality?: { name?: string } };
  languages?: { name?: string }[];
  releaseGroup?: string;
  customFormats?: { id?: number; name?: string }[];
  customFormatScore?: number;
  mediaInfo?: MediaInfo;
};

export type MediaInfo = { audioCodec?: string; audioChannels?: number; videoCodec?: string; videoDynamicRange?: string; videoDynamicRangeType?: string; resolution?: string; subtitles?: string; audioLanguages?: string; runTime?: string };

export type SeasonTone = 'ok' | 'info' | 'err' | 'warn';

export type SeasonGroup = { number: number; monitored: boolean; summary: string; size: number; tone: SeasonTone; episodes: Episode[] };

export const base = (instance: string) => `/api/i/${encodeURIComponent(instance)}/api/v3`;

export const commandStatusUrl = (instance: string, id: number) => `${base(instance)}/command/${id}`;

export function detailUrls(type: ArrType, instance: string, id: number) {
  if (type === 'radarr') return { item: `${base(instance)}/movie/${id}`, episodes: '' };
  return { item: `${base(instance)}/series/${id}`, episodes: `${base(instance)}/episode?seriesId=${id}&includeEpisodeFile=true` };
}

export function coverUrl(instance: string, id: number, file: string, version = ''): string {
  return `/api/i/${encodeURIComponent(instance)}/MediaCover/${id}/${file}${version ? `?${version}` : ''}`;
}

const versionPart = /^[^?#]*\?(lastWrite=[0-9]+|h=[0-9a-f]+)$/;

export function coverVersions(images: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of Array.isArray(images) ? images : []) {
    const version = typeof i?.coverType === 'string' && typeof i.url === 'string' ? versionPart.exec(i.url)?.[1] : undefined;
    if (version) out[i.coverType] = version;
  }
  return out;
}

const sizes = {
  poster: [['poster-250.jpg', 170], ['poster-500.jpg', 340], ['poster.jpg', 680]],
  fanart: [['fanart-180.jpg', 320], ['fanart-360.jpg', 640], ['fanart.jpg', 1920]],
  banner: [['banner-35.jpg', 190], ['banner-70.jpg', 379], ['banner.jpg', 758]],
} as const;

export const coverSet = (instance: string, id: number, kind: keyof typeof sizes, version = ''): string =>
  sizes[kind].map(([file, width]) => `${coverUrl(instance, id, file, version)} ${width}w`).join(', ');

export const heroUrl = (instance: string, id: number, version = '') => coverUrl(instance, id, 'fanart.jpg', version);

export function searchCommand(type: ArrType, instance: string, id: number, target: Target): Call {
  if (target.kind === 'season') return command(instance, { name: 'SeasonSearch', seriesId: id, seasonNumber: target.season });
  if (target.kind === 'episode') return command(instance, { name: 'EpisodeSearch', episodeIds: [target.id] });
  return command(instance, type === 'sonarr' ? { name: 'SeriesSearch', seriesId: id } : { name: 'MoviesSearch', movieIds: [id] });
}

export function refreshCommand(type: ArrType, instance: string, id: number): Call {
  return command(instance, type === 'sonarr' ? { name: 'RefreshSeries', seriesId: id } : { name: 'RefreshMovie', movieIds: [id] });
}

export function monitorItem(type: ArrType, instance: string, item: { id: number }, monitored: boolean): Call {
  return { method: 'PUT', path: `${base(instance)}/${type === 'sonarr' ? 'series' : 'movie'}/${item.id}`, body: { ...item, monitored } };
}

export function deleteCall(type: ArrType, instance: string, id: number, deleteFiles: boolean, exclusion: boolean): Call {
  const [list, flag] = type === 'sonarr' ? ['series', 'addImportListExclusion'] : ['movie', 'addImportExclusion'];
  return { method: 'DELETE', path: `${base(instance)}/${list}/${id}?deleteFiles=${deleteFiles}&${flag}=${exclusion}` };
}

export function monitorSeason(instance: string, series: { id: number; seasons: Season[] }, season: number, monitored: boolean): Call {
  const seasons = series.seasons.map((s) => (s.seasonNumber === season ? { ...s, monitored } : s));
  return { method: 'PUT', path: `${base(instance)}/series/${series.id}`, body: { ...series, seasons } };
}

export function monitorEpisodes(instance: string, episodeIds: number[], monitored: boolean): Call {
  return { method: 'PUT', path: `${base(instance)}/episode/monitor`, body: { episodeIds, monitored } };
}

export type EpisodeState = { kind: 'downloaded' | 'downloading' | 'missing' | 'unaired' | 'unmonitored'; label: string; progress?: number };

export function episodeState(e: Episode, now: Date, download?: Download): EpisodeState {
  if (e.hasFile) return { kind: 'downloaded', label: e.episodeFile?.quality?.quality?.name ?? 'File' };
  if (download) return { kind: 'downloading', label: downloadLabel(download), progress: download.progress };
  if (!e.monitored) return { kind: 'unmonitored', label: 'Unmonitored' };
  return e.airDateUtc && new Date(e.airDateUtc) <= now ? { kind: 'missing', label: 'Missing' } : { kind: 'unaired', label: 'Unaired' };
}

const markers: Record<string, string> = { midseason: 'Midseason Finale', season: 'Season Finale', series: 'Series Finale' };

export const episodeMarker = (e: { finaleType?: string }): string => markers[e.finaleType ?? ''] ?? '';

export const seasonLabel = (n: number) => (n === 0 ? 'Specials' : `Season ${n}`);

export const newestFirst = (a: { seasonNumber: number; episodeNumber: number }, b: { seasonNumber: number; episodeNumber: number }): number => b.seasonNumber - a.seasonNumber || b.episodeNumber - a.episodeNumber;

export function rangeBetween(ids: number[], from: number, to: number): number[] {
  const a = ids.indexOf(from);
  const b = ids.indexOf(to);
  return a < 0 || b < 0 ? [to] : ids.slice(Math.min(a, b), Math.max(a, b) + 1);
}

export function markRange(e: { id: number; monitored: boolean }, ids: number[], anchor: number, shift: boolean): { ids: number[]; monitored: boolean } {
  return { ids: shift && anchor ? rangeBetween(ids, anchor, e.id) : [e.id], monitored: !e.monitored };
}

export function groupSeasons(seasons: Season[], episodes: Episode[], downloads: Map<string, Download> = new Map()): SeasonGroup[] {
  return [...seasons]
    .sort((a, b) => b.seasonNumber - a.seasonNumber)
    .map((s) => {
      const mine = episodes.filter((e) => e.seasonNumber === s.seasonNumber).sort(newestFirst);
      const have = s.statistics?.episodeFileCount ?? 0;
      const expected = s.statistics?.episodeCount ?? 0;
      const loading = mine.filter((e) => !e.hasFile && downloads.has(episodeCode(e.seasonNumber, e.episodeNumber))).length;
      const tone: SeasonTone = expected > 0 && have >= expected ? 'ok' : loading > 0 ? 'info' : s.monitored ? 'err' : 'warn';
      return { number: s.seasonNumber, monitored: s.monitored, summary: `${have}${loading ? ` + ${loading}` : ''} / ${expected}`, size: s.statistics?.sizeOnDisk ?? 0, tone, episodes: mine };
    });
}

type CommandState = { status: string; message?: string };
export type CommandEnd = { state: 'completed' | 'failed' | 'running' | 'stopped'; message: string };

const failedStatuses = ['failed', 'aborted', 'cancelled', 'orphaned'];

export function awaitCommand(get: () => Promise<CommandState>, wait: number, tries: number, leave: AbortSignal, doc?: Visibility): Promise<CommandEnd> {
  return new Promise((resolve) => {
    if (leave.aborted) return resolve({ state: 'stopped', message: '' });
    let left = tries;
    const end = (result: CommandEnd) => {
      stop();
      leave.removeEventListener('abort', stopped);
      resolve(result);
    };
    const stopped = () => end({ state: 'stopped', message: '' });
    leave.addEventListener('abort', stopped);
    const stop = poll(async () => {
      try {
        const c = await get();
        if (c.status === 'completed') end({ state: 'completed', message: '' });
        else if (failedStatuses.includes(c.status)) end({ state: 'failed', message: c.message || 'The command failed' });
        else if (--left <= 0) end({ state: 'running', message: '' });
      } catch (e) {
        end({ state: 'failed', message: messageOf(e) });
      }
    }, wait, doc);
  });
}

export type DetailItem = {
  id: number;
  title: string;
  year: number;
  status: string;
  monitored: boolean;
  overview?: string;
  network?: string;
  studio?: string;
  path: string;
  qualityProfileId: number;
  tags: number[];
  runtime?: number;
  ended?: boolean;
  lastAired?: string;
  certification?: string;
  genres?: string[];
  ratings?: unknown;
  originalLanguage?: { name?: string };
  alternateTitles?: { title: string }[];
  tvdbId?: number;
  imdbId?: string;
  tvMazeId?: number;
  tmdbId?: number;
  website?: string;
  youTubeTrailerId?: string;
  collection?: { title?: string };
  seasons?: Season[];
  seriesType?: string;
  seasonFolder?: boolean;
  monitorNewItems?: string;
  minimumAvailability?: string;
  statistics?: { sizeOnDisk?: number };
  sizeOnDisk?: number;
  images?: unknown;
};

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function day(iso: string | undefined): string {
  return iso ? dayFormat.format(new Date(iso)) : '';
}

export type EditForm = { monitored: boolean; profile: number; path: string; tags: number[]; seriesType: string; seasonFolder: boolean; monitorNew: string; availability: string };

export function editForm(type: ArrType, item: DetailItem): EditForm {
  return {
    monitored: item.monitored,
    profile: item.qualityProfileId,
    path: item.path,
    tags: [...item.tags],
    seriesType: type === 'sonarr' ? (item.seriesType ?? 'standard') : 'standard',
    seasonFolder: type === 'sonarr' ? (item.seasonFolder ?? true) : true,
    monitorNew: type === 'sonarr' ? (item.monitorNewItems ?? 'all') : 'all',
    availability: type === 'radarr' ? (item.minimumAvailability ?? 'announced') : 'announced',
  };
}

export const pathChanged = (item: { path: string }, form: EditForm) => form.path.trim() !== item.path;

export function editCall(type: ArrType, instance: string, item: DetailItem, form: EditForm, moveFiles: boolean): Call {
  const chosen = { ...item, monitored: form.monitored, qualityProfileId: form.profile, path: form.path.trim(), tags: form.tags };
  const body = type === 'sonarr' ? { ...chosen, seriesType: form.seriesType, seasonFolder: form.seasonFolder, monitorNewItems: form.monitorNew } : { ...chosen, minimumAvailability: form.availability };
  return { method: 'PUT', path: `${base(instance)}/${type === 'sonarr' ? 'series' : 'movie'}/${item.id}?moveFiles=${moveFiles}`, body };
}

export type HistoryRecord = {
  id: number;
  date: string;
  eventType: string;
  sourceTitle: string;
  quality?: { quality?: { name?: string } };
  episodeId?: number;
};
export type HistoryRow = { id: number; date: string; event: string; title: string; detail: string };

const eventLabels: Record<string, string> = {
  grabbed: 'Grabbed',
  downloadFolderImported: 'Imported',
  downloadFailed: 'Failed',
  episodeFileDeleted: 'File deleted',
  movieFileDeleted: 'File deleted',
  episodeFileRenamed: 'Renamed',
  seriesFolderImported: 'Folder imported',
  movieFolderImported: 'Folder imported',
  downloadIgnored: 'Ignored',
  movieFileRenamed: 'Renamed',
};

export function historyUrl(type: ArrType, instance: string, id: number, season?: number): string {
  if (type === 'radarr') return `${base(instance)}/history/movie?movieId=${id}`;
  return `${base(instance)}/history/series?seriesId=${id}${season === undefined ? '' : `&seasonNumber=${season}`}`;
}

export function historyRows(raw: HistoryRecord[], episodes: Episode[] = []): HistoryRow[] {
  const byId = new Map(episodes.map((e) => [e.id, e]));
  return raw
    .map((r) => {
      const episode = byId.get(r.episodeId ?? 0);
      return {
        id: r.id,
        date: r.date,
        event: eventLabels[r.eventType] ?? r.eventType,
        title: r.sourceTitle,
        detail: [episode && episodeCode(episode.seasonNumber, episode.episodeNumber), r.quality?.quality?.name].filter(Boolean).join(' · '),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function mediaSummary(info?: MediaInfo): string {
  if (!info) return '';
  const audio = [info.audioCodec, info.audioChannels].filter(Boolean).join(' ');
  return [audio, info.videoCodec, info.videoDynamicRangeType || info.videoDynamicRange].filter(Boolean).join(' · ');
}

export const episodeHistoryUrl = (instance: string, episodeId: number): string => `${base(instance)}/history?episodeId=${episodeId}&pageSize=50&sortKey=date&sortDirection=descending`;

export const markFailedCall = (instance: string, historyId: number): Call => ({ method: 'POST', path: `${base(instance)}/history/failed/${historyId}` });

export function neighbours(ids: number[], id: number): { prev?: number; next?: number } {
  const at = ids.indexOf(id);
  if (ids.length < 2 || at < 0) return {};
  return { prev: ids[(at + ids.length - 1) % ids.length], next: ids[(at + 1) % ids.length] };
}

export const deleteDefaults = () => ({ deleteFiles: false, exclusion: false });

export const editDefaults = () => ({ moveFiles: false });

export type DetailAction = { key: string; label: string; group: number };

export function detailActions(type: ArrType): DetailAction[] {
  const file = type === 'sonarr' ? 'Manage Episodes' : 'Manage Files';
  const head: DetailAction[] =
    type === 'sonarr'
      ? [
          { key: 'refresh', label: 'Refresh & Scan', group: 0 },
          { key: 'search', label: 'Search Monitored', group: 0 },
        ]
      : [
          { key: 'refresh', label: 'Refresh & Scan', group: 0 },
          { key: 'search', label: 'Search Movie', group: 0 },
          { key: 'interactive', label: 'Interactive Search', group: 0 },
        ];
  const tail: DetailAction[] = [
    { key: 'rename', label: 'Preview Rename', group: 1 },
    { key: 'files', label: file, group: 1 },
    { key: 'history', label: 'History', group: 1 },
    ...(type === 'sonarr' ? [{ key: 'monitoring', label: 'Series Monitoring', group: 2 }] : []),
    { key: 'edit', label: 'Edit', group: 2 },
    { key: 'delete', label: 'Delete', group: 2 },
    ...(type === 'sonarr' ? [{ key: 'expand', label: 'Expand All', group: 3 }] : []),
  ];
  return [...head, ...tail];
}

export const monitorOptions = [
  { value: 'all', label: 'All Episodes' },
  { value: 'future', label: 'Future Episodes' },
  { value: 'missing', label: 'Missing Episodes' },
  { value: 'existing', label: 'Existing Episodes' },
  { value: 'recent', label: 'Recent Episodes' },
  { value: 'pilot', label: 'Pilot Episode' },
  { value: 'firstSeason', label: 'First Season' },
  { value: 'lastSeason', label: 'Last Season' },
  { value: 'monitorSpecials', label: 'Monitor Specials' },
  { value: 'unmonitorSpecials', label: 'Unmonitor Specials' },
  { value: 'none', label: 'None' },
];

export const seasonPassCall = (instance: string, seriesId: number, monitor: string): Call => ({
  method: 'POST',
  path: `${base(instance)}/seasonpass`,
  body: { series: [{ id: seriesId }], monitoringOptions: { monitor } },
});

export const creditsUrl = (instance: string, movieId: number): string => `${base(instance)}/credit?movieId=${movieId}`;

export const extraFilesUrl = (instance: string, movieId: number): string => `${base(instance)}/extrafile?movieId=${movieId}`;

type Credit = { personName: string; character?: string; job?: string; department?: string; type: string; order?: number };

export function creditRows(raw: Credit[]): { cast: { name: string; role: string }[]; crew: { name: string; role: string }[] } {
  const named = raw.filter((c) => c.personName);
  const cast = named
    .filter((c) => c.type === 'cast')
    .map((c, i) => ({ c, i }))
    .sort((a, b) => (a.c.order ?? Infinity) - (b.c.order ?? Infinity) || a.i - b.i)
    .map(({ c }) => ({ name: c.personName, role: c.character ?? '' }));
  const crew = named.filter((c) => c.type === 'crew').map((c) => ({ name: c.personName, role: c.job ?? c.department ?? '' }));
  return { cast, crew };
}

export type MovieFileRecord = {
  id: number;
  relativePath?: string;
  path?: string;
  size?: number;
  quality?: { quality?: { name?: string } };
  languages?: { name?: string }[];
  customFormats?: { id?: number; name?: string }[];
  customFormatScore?: number;
  mediaInfo?: MediaInfo;
};

const names = (list?: { name?: string }[]) => (list ?? []).map((x) => x.name).filter(Boolean).join(', ');

export function movieFileRow(f: MovieFileRecord, scores: Map<number, number> = new Map()) {
  return {
    id: f.id,
    path: f.relativePath ?? f.path ?? '',
    media: mediaSummary(f.mediaInfo),
    languages: names(f.languages),
    quality: f.quality?.quality?.name ?? 'Unknown',
    formats: names(f.customFormats),
    formatList: formatRows(f.customFormats, scores),
    score: f.customFormatScore ?? 0,
    size: f.size ?? 0,
  };
}

const extraTypes: Record<string, string> = { subtitle: 'Subtitle', audio: 'Audio', metadata: 'Metadata' };

export const extraRows = (raw: { id: number; type?: string; relativePath?: string }[]): { id: number; name: string; type: string }[] =>
  raw.map((x) => ({ id: x.id, name: x.relativePath ?? '', type: extraTypes[(x.type ?? '').toLowerCase()] ?? 'Other' }));
