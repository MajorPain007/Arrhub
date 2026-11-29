import type { Call } from './activity.ts';
import { messageOf } from './api.ts';
import { poll, type Visibility } from './poll.ts';
import { command, type ArrType } from './wanted.ts';

export type Target = { kind: 'series' } | { kind: 'season'; season: number } | { kind: 'episode'; id: number } | { kind: 'movie' };

export type Season = { seasonNumber: number; monitored: boolean; statistics?: { episodeFileCount?: number; totalEpisodeCount?: number } };

export type Episode = {
  id: number;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  airDateUtc?: string;
  hasFile: boolean;
  monitored: boolean;
  episodeFileId?: number;
  episodeFile?: { quality?: { quality?: { name?: string } } };
};

export type SeasonGroup = { number: number; monitored: boolean; summary: string; episodes: Episode[] };

export const base = (instance: string) => `/api/i/${encodeURIComponent(instance)}/api/v3`;

export const commandStatusUrl = (instance: string, id: number) => `${base(instance)}/command/${id}`;

export function detailUrls(type: ArrType, instance: string, id: number) {
  if (type === 'radarr') return { item: `${base(instance)}/movie/${id}`, episodes: '' };
  return { item: `${base(instance)}/series/${id}`, episodes: `${base(instance)}/episode?seriesId=${id}&includeEpisodeFile=true` };
}

export function coverUrl(instance: string, id: number, file: string): string {
  return `/api/i/${encodeURIComponent(instance)}/MediaCover/${id}/${file}`;
}

export const heroUrl = (instance: string, id: number) => coverUrl(instance, id, 'fanart.jpg');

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

export function episodeStatus(e: Episode, now: Date): string {
  if (e.hasFile) return e.episodeFile?.quality?.quality?.name ?? 'File';
  if (!e.monitored) return 'Unmonitored';
  return e.airDateUtc && new Date(e.airDateUtc) <= now ? 'Missing' : 'Unaired';
}

export const seasonLabel = (n: number) => (n === 0 ? 'Specials' : `Season ${n}`);

export const newestFirst = (a: { seasonNumber: number; episodeNumber: number }, b: { seasonNumber: number; episodeNumber: number }): number => b.seasonNumber - a.seasonNumber || b.episodeNumber - a.episodeNumber;

export function groupSeasons(seasons: Season[], episodes: Episode[]): SeasonGroup[] {
  return [...seasons]
    .sort((a, b) => b.seasonNumber - a.seasonNumber)
    .map((s) => ({
      number: s.seasonNumber,
      monitored: s.monitored,
      summary: `${s.statistics?.episodeFileCount ?? 0}/${s.statistics?.totalEpisodeCount ?? 0} episodes`,
      episodes: episodes.filter((e) => e.seasonNumber === s.seasonNumber).sort(newestFirst),
    }));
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
  seasons?: Season[];
  seriesType?: string;
  seasonFolder?: boolean;
  minimumAvailability?: string;
  statistics?: { sizeOnDisk?: number };
  sizeOnDisk?: number;
  hasFile?: boolean;
  movieFile?: { size?: number; relativePath?: string; quality?: { quality?: { name?: string } } };
};

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function day(iso: string | undefined): string {
  return iso ? dayFormat.format(new Date(iso)) : '';
}

export type EditForm = { monitored: boolean; profile: number; path: string; tags: number[]; seriesType: string; seasonFolder: boolean; availability: string };

export function editForm(type: ArrType, item: DetailItem): EditForm {
  return {
    monitored: item.monitored,
    profile: item.qualityProfileId,
    path: item.path,
    tags: [...item.tags],
    seriesType: type === 'sonarr' ? (item.seriesType ?? 'standard') : 'standard',
    seasonFolder: type === 'sonarr' ? (item.seasonFolder ?? true) : true,
    availability: type === 'radarr' ? (item.minimumAvailability ?? 'announced') : 'announced',
  };
}

export const pathChanged = (item: { path: string }, form: EditForm) => form.path.trim() !== item.path;

export function editCall(type: ArrType, instance: string, item: DetailItem, form: EditForm, moveFiles: boolean): Call {
  const chosen = { ...item, monitored: form.monitored, qualityProfileId: form.profile, path: form.path.trim(), tags: form.tags };
  const body = type === 'sonarr' ? { ...chosen, seriesType: form.seriesType, seasonFolder: form.seasonFolder } : { ...chosen, minimumAvailability: form.availability };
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

const two = (n: number) => String(n).padStart(2, '0');
const episodeCode = (e: Episode) => `S${two(e.seasonNumber)}E${two(e.episodeNumber)}`;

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
        detail: [episode && episodeCode(episode), r.quality?.quality?.name].filter(Boolean).join(' · '),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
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
