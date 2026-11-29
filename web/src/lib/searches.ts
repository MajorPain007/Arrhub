import type { ReleaseRow, ReleaseTarget } from './releases.ts';
import type { ArrType } from './wanted.ts';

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

export function searchError(e: { status?: number; message: string }): string {
  return e.status === 502 && e.message.includes('no answer in time') ? 'The indexers did not answer within 15 minutes' : e.message;
}

const count = (n: number) => `${n} release${n === 1 ? '' : 's'}`;

export const doneText = (s: SearchEntry) => `Search for ${s.title} done – ${count(s.rows.length)}`;

export const pillText = (s: SearchEntry) => (s.state === 'running' ? s.title : s.state === 'done' ? `${s.title} · ${s.rows.length}` : `${s.title} · failed`);
