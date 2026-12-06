import type { Call, QueueItem } from './activity.ts';
import { addedDate } from './dates.ts';
import { downloadLabel, downloadsOf, movieDownload, runtimeText } from './facts.ts';
import type { ReleaseTarget } from './releases.ts';
import type { AppRoute } from './router.ts';
import { known } from './pick.ts';

export type Kind = 'missing' | 'cutoff';
export type ArrType = 'sonarr' | 'radarr';

export type WantedRecord = {
  id: number;
  title: string;
  seriesId?: number;
  seasonNumber?: number;
  episodeNumber?: number;
  airDateUtc?: string;
  series?: { title: string };
  year?: number;
  inCinemas?: string;
  digitalRelease?: string;
  physicalRelease?: string;
  monitored?: boolean;
  lastSearchTime?: string;
  runtime?: number;
  status?: string;
  episodeFile?: RecordFile;
  movieFile?: RecordFile;
};

type RecordFile = { quality?: { quality?: { name?: string } }; languages?: { name: string }[] };

export type WantedPage = { page: number; pageSize: number; totalRecords: number; records: WantedRecord[] };

export type WantedRow = { id: number; title: string; detail: string; seriesId?: number; movieId?: number };

const wantedPageSize = 50;

export type WantedFilter = 'monitored' | 'unmonitored';
export type WantedView = { filter: WantedFilter; sortKey: string; direction: 'ascending' | 'descending' };

export function wantedUrl(type: ArrType, instance: string, kind: Kind, page: number, view?: WantedView): string {
  const series = type === 'sonarr' ? '&includeSeries=true' : '';
  const root = `/api/i/${encodeURIComponent(instance)}/api/v3/wanted/${kind}?page=${page}&pageSize=${wantedPageSize}&monitored=${view?.filter !== 'unmonitored'}${series}`;
  if (!view) return root;
  const file = type === 'sonarr' && kind === 'cutoff' ? '&includeEpisodeFile=true' : '';
  const sort = view.sortKey ? `&sortKey=${encodeURIComponent(view.sortKey)}&sortDirection=${view.direction}` : '';
  return root + file + sort;
}

export const wantedSorts = (type: ArrType): { key: string; label: string }[] =>
  type === 'sonarr'
    ? [
        { key: 'series.sortTitle', label: 'Series' },
        { key: 'episodes.airDateUtc', label: 'Air Date' },
        { key: 'episodes.lastSearchTime', label: 'Last Searched' },
      ]
    : [
        { key: 'movieMetadata.sortTitle', label: 'Movie' },
        { key: 'movieMetadata.year', label: 'Year' },
        { key: 'movieMetadata.status', label: 'Status' },
        { key: 'movieMetadata.inCinemas', label: 'In Cinemas' },
        { key: 'movieMetadata.digitalRelease', label: 'Digital' },
        { key: 'movieMetadata.physicalRelease', label: 'Physical' },
        { key: 'movieMetadata.runtime', label: 'Runtime' },
        { key: 'movies.lastSearchTime', label: 'Last Searched' },
      ];

export const defaultWantedView = (type: ArrType): WantedView =>
  type === 'sonarr' ? { filter: 'monitored', sortKey: 'episodes.airDateUtc', direction: 'descending' } : { filter: 'monitored', sortKey: 'movieMetadata.sortTitle', direction: 'ascending' };

export function unmonitorCall(type: ArrType, instance: string, ids: number[]): Call {
  const base = `/api/i/${encodeURIComponent(instance)}/api/v3`;
  return type === 'sonarr' ? { method: 'PUT', path: `${base}/episode/monitor`, body: { episodeIds: ids, monitored: false } } : { method: 'PUT', path: `${base}/movie/editor`, body: { movieIds: ids, monitored: false } };
}

export const interactiveTarget = (type: ArrType, row: { id: number }): ReleaseTarget => (type === 'sonarr' ? { kind: 'episode', id: row.id } : { kind: 'movie', id: row.id });

export const rowRoute = (type: ArrType, instance: string, row: { id: number; seriesId?: number; movieId?: number }): AppRoute =>
  type === 'sonarr' ? { page: 'app', id: instance, area: 'library', item: row.seriesId, episode: row.id } : { page: 'app', id: instance, area: 'library', item: row.movieId };

export const manualImportRoute = (instance: string): AppRoute => ({ page: 'app', id: instance, area: 'activity', sub: 'import' });

export function wantedFields(type: ArrType, kind: Kind): { key: string; label: string }[] {
  const quality = kind === 'cutoff' ? [{ key: 'quality', label: 'Quality' }, { key: 'languages', label: 'Languages' }] : [];
  const searched = { key: 'lastSearched', label: 'Last Searched' };
  if (type === 'sonarr') return [{ key: 'airDate', label: 'Air Date' }, ...quality, searched, { key: 'status', label: 'Status' }];
  return [{ key: 'status', label: 'Status' }, { key: 'inCinemas', label: 'In Cinemas' }, { key: 'digital', label: 'Digital Release' }, { key: 'physical', label: 'Physical Release' }, { key: 'runtime', label: 'Runtime' }, ...quality, searched];
}

export const wantedFieldsKey = (type: ArrType) => `arrhub.wanted.fields.${type}`;

export function storedWantedFields(type: ArrType, kind: Kind, raw: string | null): string[] {
  const all = wantedFields(type, kind).map((f) => f.key);
  const list = known(all, raw, all);
  return all.filter((k) => list.includes(k));
}

const availability: Record<string, string> = { announced: 'Announced', inCinemas: 'In Cinemas', released: 'Released' };

function statusText(type: ArrType, kind: Kind, r: WantedRecord, ctx: { instance: string; queue: QueueItem[] }): string {
  const download = type === 'sonarr' ? downloadsOf(ctx.queue, ctx.instance, r.seriesId ?? 0).get(episodeCode(r.seasonNumber, r.episodeNumber)) : movieDownload(ctx.queue, ctx.instance, r.id);
  if (download) return downloadLabel(download);
  if (type === 'sonarr') return kind === 'cutoff' ? 'Cutoff Unmet' : 'Missing';
  return availability[r.status ?? ''] ?? (r.status ? r.status[0].toUpperCase() + r.status.slice(1) : '');
}

export function wantedCells(type: ArrType, kind: Kind, r: WantedRecord, ctx: { instance: string; queue: QueueItem[] }): Record<string, string> {
  const file = type === 'sonarr' ? r.episodeFile : r.movieFile;
  return {
    airDate: addedDate(r.airDateUtc ?? ''),
    lastSearched: addedDate(r.lastSearchTime ?? ''),
    inCinemas: addedDate(r.inCinemas ?? ''),
    digital: addedDate(r.digitalRelease ?? ''),
    physical: addedDate(r.physicalRelease ?? ''),
    runtime: runtimeText(r.runtime),
    quality: file?.quality?.quality?.name ?? '',
    languages: (file?.languages ?? []).map((l) => l.name).join(', '),
    status: statusText(type, kind, r, ctx),
  };
}

export const command = (instance: string, body: unknown): Call => ({ method: 'POST', path: `/api/i/${encodeURIComponent(instance)}/api/v3/command`, body });

export function searchSelected(type: ArrType, instance: string, ids: number[]): Call {
  return command(instance, type === 'sonarr' ? { name: 'EpisodeSearch', episodeIds: ids } : { name: 'MoviesSearch', movieIds: ids });
}

export function searchAll(type: ArrType, instance: string, kind: Kind): Call {
  const missing = kind === 'missing';
  if (type === 'sonarr') return command(instance, { name: missing ? 'MissingEpisodeSearch' : 'CutoffUnmetEpisodeSearch', monitored: true });
  return command(instance, { name: missing ? 'MissingMoviesSearch' : 'CutoffUnmetMoviesSearch' });
}

const two = (n = 0) => String(n).padStart(2, '0');

export const episodeCode = (season?: number, episode?: number) => `S${two(season)}E${two(episode)}`;

export function wantedRows(type: ArrType, page: WantedPage): WantedRow[] {
  return page.records.map((r) =>
    type === 'sonarr'
      ? { id: r.id, title: r.series?.title ?? '', detail: `${episodeCode(r.seasonNumber, r.episodeNumber)} ${r.title}`, seriesId: r.seriesId }
      : { id: r.id, title: r.title, detail: r.year ? String(r.year) : '', movieId: r.id },
  );
}

export function wantedPageCount(page: WantedPage): number {
  return Math.max(1, Math.ceil(page.totalRecords / page.pageSize));
}
