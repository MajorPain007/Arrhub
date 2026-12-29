import type { Call } from './activity.ts';
import { base } from './detail.ts';
import { command, episodeCode, type ArrType } from './wanted.ts';
import { t } from './i18n.ts';
import { formatRows, type ReleaseRow } from './releases.ts';

type Quality = { quality?: { name?: string } };
type EpisodeRef = { id: number; seasonNumber: number; episodeNumber: number };

export type ManualRecord = {
  path: string;
  size: number;
  quality?: Quality;
  languages?: { name?: string }[];
  releaseGroup?: string;
  downloadId?: string;
  indexerFlags?: number;
  releaseType?: string;
  episodeFileId?: number;
  movieFileId?: number;
  series?: { id: number; title: string };
  movie?: { id: number; title: string };
  seasonNumber?: number;
  episodes?: EpisodeRef[];
  rejections?: { reason: string; type: string }[];
  customFormats?: { id?: number; name?: string }[];
  customFormatScore?: number;
};

export type ManualRow = {
  path: string;
  name: string;
  size: number;
  quality: unknown;
  qualityName: string;
  languages: unknown[];
  language: string;
  releaseGroup: string;
  downloadId: string;
  indexerFlags: number;
  releaseType: string;
  itemId: number;
  title: string;
  season: number | null;
  episodeIds: number[];
  episode: string;
  rejections: string[];
  score: number;
  formats: ReleaseRow['formats'];
  selected: boolean;
};

export type Source = { folder: string } | { downloadId: string } | { seriesId: number } | { movieId: number };
export type ImportMode = 'auto' | 'move' | 'copy';

export function manualUrl(instance: string, source: Source): string {
  const [[key, value]] = Object.entries(source);
  return `${base(instance)}/manualimport?${key}=${encodeURIComponent(value)}`;
}

export const queueUrl = (instance: string) => `${base(instance)}/queue?pageSize=1000`;

export function queueDownloads(raw: { downloadId?: string; title: string }[]): { id: string; title: string }[] {
  const seen = new Map<string, string>();
  for (const r of raw) if (r.downloadId && !seen.has(r.downloadId)) seen.set(r.downloadId, r.title);
  return [...seen].map(([id, title]) => ({ id, title }));
}

export function episodeLabel(episodes: EpisodeRef[]): string {
  return [...episodes]
    .sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber)
    .map((e) => episodeCode(e.seasonNumber, e.episodeNumber))
    .join(', ');
}

export function canImport(type: ArrType, row: ManualRow): boolean {
  return row.itemId > 0 && (type === 'radarr' || row.episodeIds.length > 0);
}

export function manualRows(type: ArrType, raw: ManualRecord[]): ManualRow[] {
  return raw.map((r) => {
    const item = type === 'sonarr' ? r.series : r.movie;
    const episodes = type === 'sonarr' ? (r.episodes ?? []) : [];
    const row: ManualRow = {
      path: r.path,
      name: r.path.split(/[/\\]/).pop() ?? r.path,
      size: r.size,
      quality: r.quality,
      qualityName: r.quality?.quality?.name ?? t('lib.unknown'),
      languages: r.languages ?? [],
      language: (r.languages ?? []).map((l) => l.name).join(', '),
      releaseGroup: r.releaseGroup ?? '',
      downloadId: r.downloadId ?? '',
      indexerFlags: r.indexerFlags ?? 0,
      releaseType: r.releaseType ?? 'unknown',
      itemId: item?.id ?? 0,
      title: item?.title ?? '',
      season: type === 'sonarr' ? (r.seasonNumber ?? episodes[0]?.seasonNumber ?? null) : null,
      episodeIds: episodes.map((e) => e.id),
      episode: episodeLabel(episodes),
      rejections: (r.rejections ?? []).map((x) => x.reason),
      score: r.customFormatScore ?? 0,
      formats: formatRows(r.customFormats, new Map()),
      selected: false,
    };
    return { ...row, selected: canImport(type, row) && row.rejections.length === 0 };
  });
}

export const unassignedRows = (type: ArrType, raw: ManualRecord[]): ManualRow[] =>
  manualRows(type, raw.filter((r) => !r.episodeFileId && !r.movieFileId)).map((r) => ({ ...r, selected: false }));

export const assignItem = (row: ManualRow, item: { id: number; title: string }): ManualRow => ({ ...row, itemId: item.id, title: item.title, season: null, episodeIds: [], episode: '', selected: false });

export const assignSeason = (row: ManualRow, season: number | null): ManualRow => ({ ...row, season, episodeIds: [], episode: '', selected: false });

export const assignEpisodes = (row: ManualRow, episodes: EpisodeRef[]): ManualRow => ({ ...row, season: episodes[0]?.seasonNumber ?? row.season, episodeIds: episodes.map((e) => e.id), episode: episodeLabel(episodes), selected: episodes.length > 0 });

export const seasonsOf = (episodes: { seasonNumber: number }[]): number[] => [...new Set(episodes.map((e) => e.seasonNumber))].sort((a, b) => b - a);

export const selectAll = (type: ArrType, rows: ManualRow[], on: boolean): ManualRow[] => rows.map((r) => ({ ...r, selected: on && canImport(type, r) }));

export function importCall(type: ArrType, instance: string, rows: ManualRow[], mode: ImportMode): Call {
  const files = rows.map((r) => {
    const shared = { path: r.path, quality: r.quality, languages: r.languages, releaseGroup: r.releaseGroup, downloadId: r.downloadId, indexerFlags: r.indexerFlags };
    return type === 'radarr' ? { ...shared, movieId: r.itemId } : { ...shared, seriesId: r.itemId, episodeIds: r.episodeIds, releaseType: r.releaseType };
  });
  return command(instance, { name: 'ManualImport', files, importMode: mode });
}

export const defaultImportMode = (): ImportMode => 'copy';

export type Recent = { folder: string; used: string };

export function readRecent(raw: string | null): Recent[] {
  try {
    const list = JSON.parse(raw ?? '[]');
    return Array.isArray(list) ? list.filter((r) => typeof r?.folder === 'string' && typeof r?.used === 'string') : [];
  } catch {
    return [];
  }
}

export const moveCall = (type: ArrType, instance: string, path: string): Call => ({ method: 'POST', path: `/api/i/${encodeURIComponent(instance)}/api/v3/command`, body: { name: type === 'sonarr' ? 'DownloadedEpisodesScan' : 'DownloadedMoviesScan', path, importMode: 'Move' } });
