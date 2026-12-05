import type { Call } from './activity.ts';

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
};

export type WantedPage = { page: number; pageSize: number; totalRecords: number; records: WantedRecord[] };

export type WantedRow = { id: number; title: string; detail: string; date: string; seriesId?: number; movieId?: number };

const wantedPageSize = 50;

export function wantedUrl(type: ArrType, instance: string, kind: Kind, page: number): string {
  const series = type === 'sonarr' ? '&includeSeries=true' : '';
  return `/api/i/${encodeURIComponent(instance)}/api/v3/wanted/${kind}?page=${page}&pageSize=${wantedPageSize}&monitored=true${series}`;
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
      ? { id: r.id, title: r.series?.title ?? '', detail: `${episodeCode(r.seasonNumber, r.episodeNumber)} ${r.title}`, date: r.airDateUtc ?? '', seriesId: r.seriesId }
      : { id: r.id, title: r.title, detail: r.year ? String(r.year) : '', date: (r.digitalRelease ?? r.physicalRelease ?? r.inCinemas ?? '').slice(0, 10), movieId: r.id },
  );
}

export function wantedPageCount(page: WantedPage): number {
  return Math.max(1, Math.ceil(page.totalRecords / page.pageSize));
}
