import type { Call } from './activity.ts';
import { dateTimeText } from './format.ts';
import { t } from './i18n.ts';
import type { AppRoute } from './router.ts';
import { episodeCode, type ArrType } from './wanted.ts';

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
  { key: 'date', label: t('act.col.date') },
  type === 'sonarr' ? { key: 'series.sortTitle', label: t('act.col.series') } : { key: 'movieMetadata.sortTitle', label: t('act.col.movie') },
  { key: 'sourceTitle', label: t('act.col.sourceTitle') },
  { key: 'indexer', label: t('act.col.indexer') },
  { key: 'quality', label: t('act.col.quality') },
  { key: 'languages', label: t('act.col.languages') },
];

export const defaultBlocklistSort = { key: 'date', direction: 'descending' as Direction };

export const blocklistPageUrl = (base: string, page: number, sortKey: string, direction: Direction, protocol = ''): string =>
  `${base}/blocklist?page=${page}&pageSize=50&sortKey=${encodeURIComponent(sortKey)}&sortDirection=${direction}${protocol && `&protocols=${protocol}`}`;

export const blocklistAllUrl = (base: string, page: number): string => `${base}/blocklist?page=${page}&pageSize=1000&sortKey=date&sortDirection=descending`;

export function blocklistEpisodesUrl(base: string, entries: BlocklistEntry[]): string {
  const ids = [...new Set(entries.flatMap((e) => e.episodeIds ?? []))];
  return ids.length ? `${base}/episode?episodeIds=${ids.join('&episodeIds=')}` : '';
}

export function episodeLabel(ids: number[] | undefined, episodes: { id: number; seasonNumber: number; episodeNumber: number }[]): string {
  return episodes
    .filter((e) => ids?.includes(e.id))
    .sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber)
    .map((e) => episodeCode(e.seasonNumber, e.episodeNumber))
    .join(', ');
}

const names = (list?: { name: string }[]): string => (list ?? []).map((l) => l.name).join(', ');

export const blocklistTitle = (e: BlocklistEntry): string => e.series?.title ?? e.movie?.title ?? '';
export const blocklistQuality = (e: BlocklistEntry): string => e.quality?.quality?.name ?? '';
export const blocklistLanguages = (e: BlocklistEntry): string => names(e.languages);
export const blocklistFormats = (e: BlocklistEntry): string => names(e.customFormats);

export function blocklistDetails(e: BlocklistEntry): { label: string; value: string }[] {
  const rows: [string, string | undefined][] = [
    [t('act.col.sourceTitle'), e.sourceTitle],
    [t('act.col.indexer'), e.indexer],
    [t('act.col.protocol'), e.protocol],
    [t('act.col.date'), e.date && dateTimeText(e.date)],
    [t('act.col.message'), e.message],
  ];
  return rows.filter((r): r is [string, string] => !!r[1]).map(([label, value]) => ({ label, value }));
}

export const clearText = (name: string, total: number): string => t('blocklist.clearText', { count: total, name });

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
