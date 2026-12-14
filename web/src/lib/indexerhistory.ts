import { has, t, type Key } from './i18n.ts';

export const eventTypes = ['releaseGrabbed', 'indexerQuery', 'indexerRss', 'indexerAuth', 'indexerInfoQuery'] as const;

export type EventType = (typeof eventTypes)[number];

export type HistoryRecord = { id: number; indexerId: number; date: string; successful: boolean; eventType: string; data: Record<string, string> };

export type HistoryPage = { totalRecords: number; records: HistoryRecord[] };

const pageSize = 50;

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

export const detailsOf = (r: HistoryRecord): { label: string; value: string }[] =>
  Object.entries(r.data)
    .filter(([, v]) => v !== '')
    .map(([k, v]) => ({ label: named('ihist.data', k), value: v }));
