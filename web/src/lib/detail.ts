import type { Call } from './activity.ts';
import { messageOf } from './api.ts';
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
  episodeFile?: { quality?: { quality?: { name?: string } } };
};

export type SeasonGroup = { number: number; monitored: boolean; summary: string; episodes: Episode[] };

const base = (instance: string) => `/api/i/${encodeURIComponent(instance)}/api/v3`;

export const commandStatusUrl = (instance: string, id: number) => `${base(instance)}/command/${id}`;

export function detailUrls(type: ArrType, instance: string, id: number) {
  if (type === 'radarr') return { item: `${base(instance)}/movie/${id}`, episodes: '' };
  return { item: `${base(instance)}/series/${id}`, episodes: `${base(instance)}/episode?seriesId=${id}&includeEpisodeFile=true` };
}

export function coverUrl(instance: string, id: number, file: string): string {
  return `/api/i/${encodeURIComponent(instance)}/MediaCover/${id}/${file}`;
}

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
  return { method: 'DELETE', path: `${base(instance)}/${type === 'sonarr' ? 'series' : 'movie'}/${id}?deleteFiles=${deleteFiles}&addImportListExclusion=${exclusion}` };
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

export function groupSeasons(seasons: Season[], episodes: Episode[]): SeasonGroup[] {
  return [...seasons]
    .sort((a, b) => b.seasonNumber - a.seasonNumber)
    .map((s) => ({
      number: s.seasonNumber,
      monitored: s.monitored,
      summary: `${s.statistics?.episodeFileCount ?? 0}/${s.statistics?.totalEpisodeCount ?? 0} episodes`,
      episodes: episodes.filter((e) => e.seasonNumber === s.seasonNumber).sort((a, b) => a.episodeNumber - b.episodeNumber),
    }));
}

type CommandState = { status: string; message?: string };
export type CommandEnd = { state: 'completed' | 'failed' | 'running'; message: string };

const failedStatuses = ['failed', 'aborted', 'cancelled', 'orphaned'];

export async function awaitCommand(get: () => Promise<CommandState>, wait: number, tries: number): Promise<CommandEnd> {
  for (let i = 0; i < tries; i++) {
    let c: CommandState;
    try {
      c = await get();
    } catch (e) {
      return { state: 'failed', message: messageOf(e) };
    }
    if (c.status === 'completed') return { state: 'completed', message: '' };
    if (failedStatuses.includes(c.status)) return { state: 'failed', message: c.message || 'The command failed' };
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  return { state: 'running', message: '' };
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
  statistics?: { sizeOnDisk?: number };
  sizeOnDisk?: number;
  hasFile?: boolean;
  movieFile?: { size?: number; relativePath?: string; quality?: { quality?: { name?: string } } };
};

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function day(iso: string | undefined): string {
  return iso ? dayFormat.format(new Date(iso)) : '';
}
