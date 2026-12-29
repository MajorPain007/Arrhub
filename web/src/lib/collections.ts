import type { Call } from './activity.ts';

export type CollectionMovie = { tmdbId: number; title: string; year: number; isExisting: boolean; raw: Record<string, unknown> };

export type CollectionRow = {
  id: number;
  title: string;
  overview: string;
  monitored: boolean;
  owned: number;
  missing: number;
  total: number;
  searchOnAdd: boolean;
  qualityProfileId: number;
  rootFolderPath: string;
  minimumAvailability: string;
  tags: number[];
  genres: string[];
  movies: CollectionMovie[];
  raw: Record<string, unknown>;
};

type Edit = Partial<Pick<CollectionRow, 'monitored' | 'qualityProfileId' | 'rootFolderPath' | 'minimumAvailability' | 'searchOnAdd' | 'tags'>>;

const base = (instance: string) => `/api/i/${encodeURIComponent(instance)}/api/v3`;

export const collectionsUrl = (instance: string) => `${base(instance)}/collection`;

function rowOf(r: Record<string, unknown>): CollectionRow {
  const movies = ((r.movies as Record<string, unknown>[] | undefined) ?? []).map((m) => ({
    tmdbId: Number(m.tmdbId ?? 0),
    title: String(m.title ?? ''),
    year: Number(m.year ?? 0),
    isExisting: m.isExisting === true,
    raw: m,
  }));
  const owned = movies.filter((m) => m.isExisting).length;
  return {
    id: Number(r.id ?? 0),
    title: String(r.title ?? ''),
    overview: String(r.overview ?? ''),
    monitored: r.monitored === true,
    owned,
    missing: movies.length - owned,
    total: movies.length,
    searchOnAdd: r.searchOnAdd === true,
    qualityProfileId: Number(r.qualityProfileId ?? 0),
    rootFolderPath: String(r.rootFolderPath ?? ''),
    minimumAvailability: String(r.minimumAvailability ?? ''),
    tags: (r.tags as number[] | undefined) ?? [],
    genres: [...new Set(movies.flatMap((m) => (Array.isArray(m.raw.genres) ? m.raw.genres.map(String) : [])))].slice(0, 3),
    movies,
    raw: r,
  };
}

const sortKey = (r: Record<string, unknown>) => String(r.sortTitle ?? r.title ?? '').toLowerCase();

export const collectionRows = (raw: Record<string, unknown>[]): CollectionRow[] => [...raw].sort((a, b) => sortKey(a).localeCompare(sortKey(b))).map(rowOf);

export const collectionEditCall = (instance: string, row: CollectionRow, edit: Edit): Call => ({ method: 'PUT', path: `${collectionsUrl(instance)}/${row.id}`, body: { ...row.raw, ...edit } });

export type CollectionChange = Edit & { monitorMovies?: boolean };

export const collectionsEditCall = (instance: string, collectionIds: number[], change: CollectionChange): Call => ({ method: 'PUT', path: collectionsUrl(instance), body: { collectionIds, ...change } });

export const libraryByTmdb = (library: { id: number; tmdbId: number }[]): Map<number, number> => new Map(library.map((m) => [m.tmdbId, m.id]));
