import type { Call } from './activity.ts';
import type { AppRoute } from './router.ts';
import type { ArrType } from './wanted.ts';

export type BlocklistEntry = {
  id: number;
  sourceTitle: string;
  date: string;
  protocol?: string;
  indexer?: string;
  message?: string;
  episodeIds?: number[];
  seriesId?: number;
  movieId?: number;
  languages?: { name: string }[];
  quality?: { quality?: { name?: string } };
  customFormats?: { name: string }[];
  series?: { title: string };
  movie?: { title: string };
};

export type Direction = 'ascending' | 'descending';

export const blocklistSorts = (type: ArrType): { key: string; label: string }[] => [
  { key: 'date', label: 'Date' },
  type === 'sonarr' ? { key: 'series.sortTitle', label: 'Series' } : { key: 'movieMetadata.sortTitle', label: 'Movie' },
  { key: 'sourceTitle', label: 'Source Title' },
  { key: 'indexer', label: 'Indexer' },
  { key: 'quality', label: 'Quality' },
  { key: 'languages', label: 'Languages' },
];

export const defaultBlocklistSort = { key: 'date', direction: 'descending' as Direction };

export const blocklistPageUrl = (base: string, page: number, sortKey: string, direction: Direction): string =>
  `${base}/blocklist?page=${page}&pageSize=50&sortKey=${encodeURIComponent(sortKey)}&sortDirection=${direction}`;

export const blocklistAllUrl = (base: string, page: number): string => `${base}/blocklist?page=${page}&pageSize=1000&sortKey=date&sortDirection=descending`;

export function blocklistEpisodesUrl(base: string, entries: BlocklistEntry[]): string {
  const ids = [...new Set(entries.flatMap((e) => e.episodeIds ?? []))];
  return ids.length ? `${base}/episode?${ids.map((id) => `episodeIds=${id}`).join('&')}` : '';
}

const two = (n: number) => String(n).padStart(2, '0');

export function episodeLabel(ids: number[] | undefined, episodes: { id: number; seasonNumber: number; episodeNumber: number }[]): string {
  return episodes
    .filter((e) => ids?.includes(e.id))
    .sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber)
    .map((e) => `S${two(e.seasonNumber)}E${two(e.episodeNumber)}`)
    .join(', ');
}

const names = (list?: { name: string }[]): string => (list ?? []).map((l) => l.name).join(', ');

export const blocklistTitle = (e: BlocklistEntry): string => e.series?.title ?? e.movie?.title ?? '';
export const blocklistQuality = (e: BlocklistEntry): string => e.quality?.quality?.name ?? '';
export const blocklistLanguages = (e: BlocklistEntry): string => names(e.languages);
export const blocklistFormats = (e: BlocklistEntry): string => names(e.customFormats);

export function blocklistDetails(e: BlocklistEntry): { label: string; value: string }[] {
  const rows: [string, string | undefined][] = [
    ['Source Title', e.sourceTitle],
    ['Indexer', e.indexer],
    ['Protocol', e.protocol],
    ['Date', e.date],
    ['Message', e.message],
  ];
  return rows.filter((r): r is [string, string] => !!r[1]).map(([label, value]) => ({ label, value }));
}

export const clearText = (name: string, total: number): string => `${total} ${total === 1 ? 'release is' : 'releases are'} removed from the blocklist of ${name} and may be grabbed again.`;

export function blocklistClearCalls(base: string, ids: number[]): Call[] {
  const calls: Call[] = [];
  for (let i = 0; i < ids.length; i += 500) calls.push({ method: 'DELETE', path: `${base}/blocklist/bulk`, body: { ids: ids.slice(i, i + 500) } });
  return calls;
}

export async function blocklistAllIds(get: (url: string) => Promise<{ records: { id: number }[]; totalRecords: number }>, base: string): Promise<number[]> {
  const ids: number[] = [];
  for (let page = 1; ; page++) {
    const res = await get(blocklistAllUrl(base, page));
    ids.push(...res.records.map((r) => r.id));
    if (res.records.length === 0 || ids.length >= res.totalRecords) return ids;
  }
}

export function blocklistRoute(type: ArrType, instance: string, e: BlocklistEntry): AppRoute | null {
  const item = type === 'sonarr' ? e.seriesId : e.movieId;
  if (!item) return null;
  const route: AppRoute = { page: 'app', id: instance, area: 'library', item };
  return type === 'sonarr' && e.episodeIds?.length ? { ...route, episode: e.episodeIds[0] } : route;
}
