import type { ReleaseRow, ReleaseTarget } from './releases.ts';
import type { ArrType } from './wanted.ts';
import { t } from './i18n.ts';

export type SearchEntry = {
  id: number;
  instance: string;
  type: ArrType;
  target: ReleaseTarget;
  title: string;
  state: 'running' | 'done' | 'error';
  rows: ReleaseRow[];
  error: string;
};

export const maxSearches = 5;
const answerLimit = 14 * 60_000;

export const canStart = (list: SearchEntry[]) => list.length < maxSearches || list.some((s) => s.state !== 'running');

export function addSearch(list: SearchEntry[], entry: SearchEntry): SearchEntry[] {
  const next = [...list, entry];
  if (next.length <= maxSearches) return next;
  const oldest = next.findIndex((s) => s.state !== 'running');
  return oldest < 0 ? next : next.filter((_, i) => i !== oldest);
}

const update = (list: SearchEntry[], id: number, change: Partial<SearchEntry>) => list.map((s) => (s.id === id ? { ...s, ...change } : s));

export const finishSearch = (list: SearchEntry[], id: number, rows: ReleaseRow[]) => update(list, id, { state: 'done', rows });

export const failSearch = (list: SearchEntry[], id: number, error: string) => update(list, id, { state: 'error', error });

export const removeSearch = (list: SearchEntry[], id: number) => list.filter((s) => s.id !== id);

export function searchError(e: { status?: number; message: string }, took: number): string {
  return took >= answerLimit && e.status === 502 && /no answer in time/.test(e.message) ? t('search.timeout') : e.message;
}

export const doneText = (s: SearchEntry) => t('search.done', { title: s.title, count: s.rows.length });

export const pillText = (s: SearchEntry) => (s.state === 'running' ? s.title : s.state === 'done' ? `${s.title} · ${s.rows.length}` : t('search.failedPill', { title: s.title }));
