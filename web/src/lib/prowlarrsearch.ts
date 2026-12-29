import type { Call } from './activity.ts';
import { messageOf } from './api.ts';
import { t, type Key } from './i18n.ts';
import { ageLabel } from './releases.ts';

export type SearchQuery = { query: string; type: string; indexerIds: number[]; categories: number[] };

export const repeat: { query: SearchQuery | null } = { query: null };

export type Category = { id: number; name?: string; subCategories?: Category[] };

export type HitRecord = {
  guid: string;
  indexerId: number;
  indexer?: string;
  title: string;
  size: number;
  ageMinutes: number;
  grabs?: number;
  seeders?: number;
  leechers?: number;
  protocol?: string;
  categories?: Category[];
  downloadUrl?: string;
  fileName?: string;
  files?: number;
  indexerFlags?: string[];
};

export type Hit = { guid: string; indexerId: number; indexer: string; title: string; size: number; ageMinutes: number; age: string; categories: string[]; category: string; files: number | null; flags: string[]; seeders: number | null; peers: string; grabs: number; protocol: string; downloadUrl: string; fileName: string };

export type HitSort = 'protocol' | 'files' | 'title' | 'indexer' | 'size' | 'age' | 'category' | 'peers' | 'grabs';

const types = ['search', 'tvsearch', 'movie', 'music', 'book'];

export const searchTypes = (): { value: string; name: string }[] => types.map((value) => ({ value, name: t(`psearch.type.${value}` as Key) }));

export function searchPath(api: string, q: SearchQuery, offset = 0): string {
  const p = new URLSearchParams({ query: q.query, type: q.type });
  for (const id of q.indexerIds) p.append('indexerIds', String(id));
  for (const id of q.categories) p.append('categories', String(id));
  p.set('limit', '100');
  p.set('offset', String(offset));
  return `${api}/search?${p}`;
}

export const categoryNames = (list: Category[]): string[] => list.filter((c) => c.id < 100000 && c.name).map((c) => c.name!);

export function hitRows(raw: HitRecord[]): Hit[] {
  const seen = new Set<string>();
  return raw.filter((r) => !seen.has(r.guid) && seen.add(r.guid)).map((r) => ({
    guid: r.guid,
    indexerId: r.indexerId,
    indexer: r.indexer ?? '',
    title: r.title ?? '',
    size: r.size ?? 0,
    ageMinutes: r.ageMinutes ?? 0,
    age: ageLabel(r.ageMinutes ?? 0),
    categories: categoryNames(r.categories ?? []),
    category: categoryNames(r.categories ?? []).join(', '),
    files: r.files ?? null,
    flags: r.indexerFlags ?? [],
    seeders: r.protocol === 'torrent' ? (r.seeders ?? 0) : null,
    peers: r.protocol === 'torrent' ? `${r.seeders ?? 0} / ${r.leechers ?? 0}` : '',
    grabs: r.grabs ?? 0,
    protocol: r.protocol ?? '',
    downloadUrl: r.downloadUrl ?? '',
    fileName: r.fileName ?? r.title ?? '',
  }));
}

const text = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

const compare: Record<HitSort, (a: Hit, b: Hit) => number> = {
  protocol: (a, b) => text(a.protocol, b.protocol),
  files: (a, b) => (a.files ?? 0) - (b.files ?? 0),
  title: (a, b) => text(a.title, b.title),
  indexer: (a, b) => text(a.indexer, b.indexer),
  size: (a, b) => a.size - b.size,
  age: (a, b) => a.ageMinutes - b.ageMinutes,
  category: (a, b) => text(a.category, b.category),
  peers: (a, b) => (a.seeders ?? -1) - (b.seeders ?? -1),
  grabs: (a, b) => a.grabs - b.grabs,
};

export function sortHits(rows: Hit[], key: HitSort, direction: 'asc' | 'desc'): Hit[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => sign * compare[key](a, b));
}

export function filterHits(rows: Hit[], filter: string): Hit[] {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => words.every((w) => `${r.title} ${r.indexer} ${r.category}`.toLowerCase().includes(w)));
}

export const grabCall = (api: string, hit: Hit): Call => ({ method: 'POST', path: `${api}/search`, body: { guid: hit.guid, indexerId: hit.indexerId } });

export function downloadPath(instance: string, hit: Hit): string | null {
  let url: URL;
  try {
    url = new URL(hit.downloadUrl);
  } catch {
    return null;
  }
  const m = /\/(\d+)\/download$/.exec(url.pathname);
  if (!m || !/^https?:$/.test(url.protocol)) return null;
  url.searchParams.delete('apikey');
  return `/api/i/${instance}/${m[1]}/download?${url.searchParams}`;
}

export async function grabEach(guids: string[], grab: (guid: string) => Promise<void>): Promise<Record<string, string>> {
  const results: Record<string, string> = {};
  for (const g of guids) {
    try {
      await grab(g);
      results[g] = '';
    } catch (e) {
      results[g] = messageOf(e);
    }
  }
  return results;
}
