import { has, t, type Key } from './i18n.ts';

export const eventTypes = ['releaseGrabbed', 'indexerQuery', 'indexerRss', 'indexerAuth', 'indexerInfoQuery'] as const;

export type EventType = (typeof eventTypes)[number];

export type HistoryRecord = { id: number; indexerId: number; date: string; successful: boolean; eventType: string; data: Record<string, string> };

export type HistoryPage = { totalRecords: number; records: HistoryRecord[] };

const pageSize = 50;

export const historyPage = (raw: Partial<HistoryPage>): HistoryPage => ({ totalRecords: raw.totalRecords ?? 0, records: (raw.records ?? []).map((r) => ({ ...r, data: r.data ?? {} })) });

export function historyPath(api: string, page: number, event: EventType | '', indexer: number): string {
  let path = `${api}/history?page=${page}&pageSize=${pageSize}&sortKey=date&sortDirection=descending`;
  if (event) path += `&eventType=${eventTypes.indexOf(event) + 1}`;
  if (indexer) path += `&indexerIds=${indexer}`;
  return path;
}

export const pagesOf = (total: number): number => Math.max(1, Math.ceil(total / pageSize));

const named = (prefix: string, key: string): string => (has(`${prefix}.${key}`) ? t(`${prefix}.${key}` as Key) : key);

export const eventLabel = (type: string): string => named('ihist.event', type);

export const queryOf = (r: HistoryRecord): string => r.data.query || r.data.grabTitle || '';

export const parameterKeys = ['imdbId', 'tmdbId', 'tvdbId', 'traktId', 'rId', 'tvMazeId', 'season', 'episode', 'artist', 'album', 'label', 'track', 'year', 'genre', 'author', 'title', 'publisher'];

export const parametersOf = (r: HistoryRecord): string =>
  parameterKeys
    .filter((k) => r.data[k])
    .map((k) => `${named('ihist.data', k)} ${r.data[k]}`)
    .join(' · ');

export type Category = { id: number; name: string; subCategories?: Category[] };

export const categoryNames = (list: Category[]): Map<number, string> => new Map(list.flatMap((c) => [c, ...(c.subCategories ?? [])]).map((c) => [c.id, c.name]));

export const categoriesText = (value: string | undefined, names: Map<number, string>): string =>
  (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((id) => names.get(Number(id)) ?? id)
    .join(', ');

export const detailsOf = (r: HistoryRecord): { label: string; value: string }[] =>
  Object.entries(r.data)
    .filter(([, v]) => v !== '')
    .map(([k, v]) => ({ label: named('ihist.data', k), value: v }));
