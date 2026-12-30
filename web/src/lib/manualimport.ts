import type { Call } from './activity.ts';
import { base } from './detail.ts';
import type { Named, QualityValue } from './files.ts';
import { command, type ArrType } from './wanted.ts';
import { t } from './i18n.ts';
import { formatRows, type ReleaseRow } from './releases.ts';

export type EpisodeRef = { id: number; seasonNumber: number; episodeNumber: number; absoluteEpisodeNumber?: number; title?: string; airDate?: string };
export type Title = { id: number; title: string; sortTitle?: string; year?: number; tvdbId?: number; tmdbId?: number; imdbId?: string; seriesType?: string };

export type ManualRecord = {
  id: number;
  path: string;
  relativePath?: string;
  folderName?: string;
  size: number;
  quality?: QualityValue;
  qualityWeight?: number;
  languages?: Named[];
  releaseGroup?: string;
  downloadId?: string;
  indexerFlags?: number;
  releaseType?: string;
  episodeFileId?: number;
  movieFileId?: number;
  series?: Title;
  movie?: Title;
  seasonNumber?: number;
  episodes?: EpisodeRef[];
  rejections?: { reason: string }[];
  customFormats?: { id?: number; name?: string }[];
  customFormatScore?: number;
};

export type ManualRow = {
  id: number;
  fileId: number;
  path: string;
  name: string;
  folderName?: string;
  size: number;
  weight: number;
  quality?: QualityValue;
  languages: Named[];
  releaseGroup: string;
  downloadId?: string;
  indexerFlags: number;
  releaseType: string;
  item: Title | null;
  season: number | null;
  episodes: EpisodeRef[];
  rejections: string[];
  score: number;
  formats: ReleaseRow['formats'];
  selected: boolean;
  before: string;
};

export type Field = 'item' | 'season' | 'episodes' | 'releaseGroup' | 'quality' | 'languages' | 'indexerFlags' | 'releaseType';
export type Change = Partial<Pick<ManualRow, Field>>;
export type Source = { folder: string } | { downloadId: string } | { seriesId: number; seasonNumber?: number } | { movieId: number };
export type ImportMode = 'auto' | 'move' | 'copy';

export const releaseTypes = ['unknown', 'singleEpisode', 'multiEpisode', 'seasonPack'] as const;

export function manualUrl(instance: string, source: Source): string {
  const query = Object.entries(source).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  return `${base(instance)}/manualimport?${query.join('&')}&filterExistingFiles=false`;
}

const assignment = (row: Pick<ManualRow, 'item' | 'season' | 'episodes'>) => JSON.stringify([row.item?.id, row.season, row.episodes.map((e) => e.id).sort((a, b) => a - b)]);

const judged = (r: ManualRecord) => ({ rejections: (r.rejections ?? []).map((x) => x.reason), score: r.customFormatScore ?? 0, formats: formatRows(r.customFormats, new Map()) });

export function manualRows(type: ArrType, raw: ManualRecord[], choose: boolean): ManualRow[] {
  return raw.map((r) => {
    const row = {
      id: r.id,
      fileId: (type === 'sonarr' ? r.episodeFileId : r.movieFileId) ?? 0,
      path: r.path,
      name: r.relativePath || (r.path.split(/[/\\]/).pop() ?? r.path),
      folderName: r.folderName,
      size: r.size,
      weight: r.qualityWeight ?? 0,
      quality: r.quality,
      languages: r.languages ?? [],
      releaseGroup: r.releaseGroup ?? '',
      downloadId: r.downloadId,
      indexerFlags: r.indexerFlags ?? 0,
      releaseType: r.releaseType ?? 'unknown',
      item: (type === 'sonarr' ? r.series : r.movie) ?? null,
      season: type === 'sonarr' ? (r.seasonNumber ?? null) : null,
      episodes: r.episodes ?? [],
      ...judged(r),
      selected: false,
      before: '',
    };
    return { ...row, selected: choose && row.size > 0 && !missing(type, row), before: assignment(row) };
  });
}

export function missing(type: ArrType, row: ManualRow): string {
  if (!row.item) return t(`manual.need.item.${type}`);
  if (type === 'sonarr' && row.season === null) return t('manual.need.season');
  if (type === 'sonarr' && !row.episodes.length) return t('manual.need.episodes');
  if (!row.quality) return t('manual.need.quality');
  return row.languages.length ? '' : t('manual.need.languages');
}

export function changed(row: ManualRow, change: Change): ManualRow {
  const cleared = 'item' in change ? { season: null, episodes: [] } : 'season' in change ? { episodes: [] } : {};
  return { ...row, ...cleared, ...change, selected: true };
}

export function spread(files: number, episodes: EpisodeRef[]): EpisodeRef[][] {
  const each = episodes.length / files;
  const sorted = [...episodes].sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber);
  return Array.from({ length: files }, (_, i) => sorted.slice(i * each, (i + 1) * each));
}

const values: Record<string, (row: ManualRow) => string | number> = {
  name: (r) => r.name,
  item: (r) => r.item?.sortTitle ?? r.item?.title ?? '',
  quality: (r) => r.weight,
  languages: (r) => r.languages.map((l) => l.name).join(', '),
  size: (r) => r.size,
  releaseType: (r) => r.releaseType,
  score: (r) => r.score,
  flags: (r) => r.indexerFlags,
  rejections: (r) => r.rejections.length,
};

export function sortManual(rows: ManualRow[], key: string, up: boolean): ManualRow[] {
  const of = values[key] ?? values.name;
  const compare = (a: string | number, b: string | number) => (typeof a === 'number' ? a - (b as number) : a.localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }));
  return [...rows].sort((a, b) => (up ? 1 : -1) * compare(of(a), of(b)));
}

const described = (type: ArrType, r: ManualRow) => {
  const shared = { path: r.path, quality: r.quality, languages: r.languages, releaseGroup: r.releaseGroup, indexerFlags: r.indexerFlags, downloadId: r.downloadId };
  return type === 'radarr' ? { ...shared, movieId: r.item?.id } : { ...shared, seriesId: r.item?.id, episodeIds: r.episodes.map((e) => e.id), releaseType: r.releaseType };
};

export const judgeCall = (type: ArrType, instance: string, rows: ManualRow[]): Call => ({
  method: 'POST',
  path: `${base(instance)}/manualimport`,
  body: rows.map((r) => ({ id: r.id, ...described(type, r), ...(type === 'sonarr' ? { seasonNumber: r.season ?? undefined } : {}) })),
});

export const rejudged = (row: ManualRow, r: ManualRecord): ManualRow => ({
  ...row,
  season: r.seasonNumber ?? row.season,
  episodes: r.episodes ?? row.episodes,
  quality: r.quality ?? row.quality,
  languages: r.languages ?? row.languages,
  releaseGroup: r.releaseGroup ?? row.releaseGroup,
  indexerFlags: r.indexerFlags ?? row.indexerFlags,
  releaseType: r.releaseType ?? row.releaseType,
  ...judged(r),
});

export function saveCalls(type: ArrType, instance: string, rows: ManualRow[], importMode: ImportMode): { edit?: Call; load?: Call } {
  const kept = rows.filter((r) => r.fileId && assignment(r) === r.before);
  const moved = rows.filter((r) => !kept.includes(r));
  const kind = type === 'sonarr' ? 'episodefile' : 'moviefile';
  const idKey = type === 'sonarr' ? 'episodeFileId' : 'movieFileId';
  return {
    edit: kept.length ? { method: 'PUT', path: `${base(instance)}/${kind}/bulk`, body: kept.map((r) => ({ id: r.fileId, releaseGroup: r.releaseGroup, quality: r.quality, languages: r.languages, indexerFlags: r.indexerFlags, ...(type === 'sonarr' ? { releaseType: r.releaseType } : {}) })) } : undefined,
    load: moved.length ? command(instance, { name: 'ManualImport', files: moved.map((r) => ({ ...described(type, r), folderName: r.folderName, [idKey]: r.fileId || undefined })), importMode }) : undefined,
  };
}

export const removeCall = (type: ArrType, instance: string, rows: ManualRow[]): Call => ({
  method: 'DELETE',
  path: `${base(instance)}/${type === 'sonarr' ? 'episodefile' : 'moviefile'}/bulk`,
  body: { [type === 'sonarr' ? 'episodeFileIds' : 'movieFileIds']: rows.map((r) => r.fileId) },
});

export const savedMode = (raw: string | null) => (['move', 'copy'] as const).find((m) => raw === JSON.stringify(m)) ?? '';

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
