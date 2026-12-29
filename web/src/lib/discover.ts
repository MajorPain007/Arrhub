import type { Call } from './activity.ts';
import { addCall, type AddForm, type Result } from './add.ts';
import { t } from './i18n.ts';

export type DiscoverFilter = 'all' | 'popular' | 'trending' | 'fresh';
export const discoverFilters: DiscoverFilter[] = ['all', 'popular', 'trending', 'fresh'];

export const discoverViews = ['table', 'grid', 'overview'] as const;
export type DiscoverView = (typeof discoverViews)[number];

export const discoverSorts = ['status', 'title', 'studio', 'cinemas', 'digital', 'physical', 'runtime', 'rating', 'popularity', 'certification'] as const;
export type DiscoverSort = (typeof discoverSorts)[number];

const optionDefaults = { recommendations: true, trending: true, popular: true, size: 'medium', year: true, studio: true, genres: true, tmdb: false, imdb: false, tomato: false, certification: true };
export type DiscoverOptions = typeof optionDefaults;
export const discoverShows = ['year', 'studio', 'genres', 'tmdb', 'imdb', 'tomato', 'certification'] as const;

type Kept = { view: DiscoverView; sort: DiscoverSort; down: boolean; filter: DiscoverFilter; options: DiscoverOptions };

export function keptDiscover(raw: string | null): Kept {
  const fresh: Kept = { view: 'overview', sort: 'popularity', down: true, filter: 'fresh', options: optionDefaults };
  try {
    const kept = JSON.parse(raw ?? '{}') as Partial<Kept>;
    return { ...fresh, ...kept, options: { ...optionDefaults, ...kept.options } };
  } catch {
    return fresh;
  }
}

type Rating = { value?: number };

export type Suggestion = Result & {
  studio: string;
  genres: string[];
  certification: string;
  popular: boolean;
  trending: boolean;
  recommended: boolean;
  existing: boolean;
  excluded: boolean;
  ratings: { tmdb: number; imdb: number; tomato: number };
};

const base = (instance: string) => `/api/i/${encodeURIComponent(instance)}/api/v3`;

export const discoverUrl = (instance: string, o: Pick<DiscoverOptions, 'recommendations' | 'trending' | 'popular'>): string =>
  `${base(instance)}/importlist/movie?includeRecommendations=${o.recommendations}&includeTrending=${o.trending}&includePopular=${o.popular}`;

export function suggestionOf(r: Result): Suggestion {
  const raw = r.raw;
  const ratings = (raw.ratings ?? {}) as Record<string, Rating | undefined>;
  return {
    ...r,
    studio: String(raw.studio ?? ''),
    genres: Array.isArray(raw.genres) ? raw.genres.map(String) : [],
    certification: String(raw.certification ?? ''),
    popular: raw.isPopular === true,
    trending: raw.isTrending === true,
    recommended: raw.isRecommendation === true,
    existing: raw.isExisting === true,
    excluded: raw.isExcluded === true,
    ratings: { tmdb: Number(ratings.tmdb?.value ?? 0), imdb: Number(ratings.imdb?.value ?? 0), tomato: Number(ratings.rottenTomatoes?.value ?? 0) },
  };
}

export function filterSuggestions(list: Suggestion[], filter: DiscoverFilter): Suggestion[] {
  if (filter === 'all') return list;
  return list.filter((s) => (filter === 'fresh' ? !s.existing && !s.excluded : s[filter]));
}

const statusOrder = ['announced', 'inCinemas', 'released'];

const sortValue: Record<DiscoverSort, (s: Suggestion) => number | string> = {
  status: (s) => statusOrder.indexOf(String(s.raw.status)),
  title: (s) => String(s.raw.sortTitle ?? s.title),
  studio: (s) => s.studio.toLowerCase(),
  cinemas: (s) => String(s.raw.inCinemas ?? ''),
  digital: (s) => String(s.raw.digitalRelease ?? ''),
  physical: (s) => String(s.raw.physicalRelease ?? ''),
  runtime: (s) => Number(s.raw.runtime ?? 0),
  rating: (s) => s.ratings.tmdb,
  popularity: (s) => Number(s.raw.popularity ?? 0),
  certification: (s) => s.certification,
};

export function sortSuggestions(list: Suggestion[], sort: DiscoverSort, down: boolean): Suggestion[] {
  const value = sortValue[sort];
  const order = (a: Suggestion, b: Suggestion) => {
    const x = value(a);
    const y = value(b);
    return x < y ? -1 : x > y ? 1 : 0;
  };
  const byTitle = (a: Suggestion, b: Suggestion) => (sortValue.title(a) < sortValue.title(b) ? -1 : 1);
  return [...list].sort((a, b) => (down ? -order(a, b) : order(a, b)) || byTitle(a, b));
}

export type DiscoverAdd = Pick<AddForm, 'movieMonitor' | 'profile' | 'availability' | 'rootFolder' | 'search'>;

export function addAllCall(instance: string, chosen: Suggestion[], form: DiscoverAdd): Call {
  const full: AddForm = { ...form, seriesType: '', seasonFolder: false, monitor: '', monitorNewItems: '', tags: [], searchCutoff: false };
  return { method: 'POST', path: `${base(instance)}/importlist/movie`, body: chosen.map((s) => addCall('radarr', instance, s, full).body) };
}

export const excludeCall = (instance: string, chosen: Suggestion[]): Call => ({
  method: 'POST',
  path: `${base(instance)}/exclusions/bulk`,
  body: chosen.map((s) => ({ tmdbId: Number(s.key), movieTitle: s.title, movieYear: s.year })),
});

export const discoverFilterLabel = (f: DiscoverFilter): string => t(`discover.${f}`);
