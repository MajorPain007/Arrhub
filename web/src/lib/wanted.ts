import type { Call, QueueItem } from './activity.ts';
import { dateText } from './format.ts';
import { downloadLabel, downloadsOf, movieDownload } from './facts.ts';
import { t } from './i18n.ts';
import { columnLabel } from './library.ts';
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
        { key: 'series.sortTitle', label: t('act.col.series') },
        { key: 'episodes.airDateUtc', label: t('wanted.airDate') },
        { key: 'episodes.lastSearchTime', label: t('wanted.lastSearched') },
      ]
    : [
        { key: 'movieMetadata.sortTitle', label: t('act.col.movie') },
        { key: 'movieMetadata.year', label: columnLabel('year') },
        { key: 'movieMetadata.inCinemas', label: columnLabel('inCinemas') },
        { key: 'movieMetadata.digitalRelease', label: t('wanted.digital') },
        { key: 'movieMetadata.physicalRelease', label: t('wanted.physical') },
        { key: 'movies.lastSearchTime', label: t('wanted.lastSearched') },
      ];

const sortedBy: Record<string, string> = {
  airDate: 'episodes.airDateUtc',
  year: 'movieMetadata.year',
  inCinemas: 'movieMetadata.inCinemas',
  digital: 'movieMetadata.digitalRelease',
  physical: 'movieMetadata.physicalRelease',
};

export function wantedSortKey(type: ArrType, field: string): string | undefined {
  const key = field === 'title' ? wantedSorts(type)[0].key : field === 'lastSearched' ? wantedSorts(type).at(-1)!.key : sortedBy[field];
  return wantedSorts(type).some((s) => s.key === key) ? key : undefined;
}

export const defaultWantedFields = (type: ArrType): string[] => [type === 'sonarr' ? 'airDate' : 'year', 'status'];

export const defaultWantedView = (type: ArrType): WantedView =>
  type === 'sonarr' ? { filter: 'monitored', sortKey: 'episodes.airDateUtc', direction: 'descending' } : { filter: 'monitored', sortKey: 'movieMetadata.sortTitle', direction: 'ascending' };

export function unmonitorCall(type: ArrType, instance: string, ids: number[]): Call {
  const base = `/api/i/${encodeURIComponent(instance)}/api/v3`;
  return type === 'sonarr' ? { method: 'PUT', path: `${base}/episode/monitor`, body: { episodeIds: ids, monitored: false } } : { method: 'PUT', path: `${base}/movie/editor`, body: { movieIds: ids, monitored: false } };
}

export const interactiveTarget = (type: ArrType, row: { id: number }): ReleaseTarget => (type === 'sonarr' ? { kind: 'episode', id: row.id } : { kind: 'movie', id: row.id });

export const rowRoute = (type: ArrType, instance: string, row: { id: number; seriesId?: number; movieId?: number }): AppRoute =>
  type === 'sonarr' ? { page: 'app', id: instance, area: 'library', item: row.seriesId, episode: row.id } : { page: 'app', id: instance, area: 'library', item: row.movieId };

export function wantedFields(type: ArrType, kind: Kind): { key: string; label: string }[] {
  const dates = type === 'sonarr' ? [{ key: 'airDate', label: t('wanted.airDate') }] : ['year', ...(kind === 'missing' ? ['inCinemas', 'digital', 'physical'] : [])].map((key) => ({ key, label: columnLabel(key) }));
  const languages = kind === 'cutoff' ? [{ key: 'languages', label: t('act.col.languages') }] : [];
  return [...dates, { key: 'lastSearched', label: t('wanted.lastSearched') }, ...languages, { key: 'status', label: columnLabel('status') }];
}

export const wantedFieldsKey = (type: ArrType) => `arrhub.wanted.fields.${type}`;

export function storedWantedFields(type: ArrType, kind: Kind, raw: string | null): string[] {
  const all = wantedFields(type, kind).map((f) => f.key);
  const list = known(all, raw, defaultWantedFields(type));
  return all.filter((k) => list.includes(k));
}

export type WantedCells = Record<string, string> & { state: 'grabbed' | 'missing' | 'quality' };

export function wantedCells(type: ArrType, kind: Kind, r: WantedRecord, ctx: { instance: string; queue: QueueItem[] }): WantedCells {
  const file = type === 'sonarr' ? r.episodeFile : r.movieFile;
  const download = type === 'sonarr' ? downloadsOf(ctx.queue, ctx.instance, r.seriesId ?? 0).get(episodeCode(r.seasonNumber, r.episodeNumber)) : movieDownload(ctx.queue, ctx.instance, r.id);
  const quality = kind === 'cutoff' ? file?.quality?.quality?.name : undefined;
  return {
    airDate: dateText(r.airDateUtc ?? ''),
    lastSearched: dateText(r.lastSearchTime ?? ''),
    inCinemas: dateText(r.inCinemas ?? ''),
    digital: dateText(r.digitalRelease ?? ''),
    physical: dateText(r.physicalRelease ?? ''),
    year: r.year ? String(r.year) : '',
    languages: (file?.languages ?? []).map((l) => l.name).join(', '),
    status: download ? downloadLabel(download) : quality || t('calendar.status.missing'),
    state: download ? 'grabbed' : quality ? 'quality' : 'missing',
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

export const episodeCode = (season?: number, episode?: number) => `${season ?? 0}x${two(episode)}`;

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
