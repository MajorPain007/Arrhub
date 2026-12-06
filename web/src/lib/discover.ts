export type DiscoverFilter = 'all' | 'recommendations' | 'trending' | 'popular' | 'lists';

export const discoverFilters: { key: DiscoverFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'recommendations', label: 'Recommendations' },
  { key: 'trending', label: 'Trending' },
  { key: 'popular', label: 'Popular' },
  { key: 'lists', label: 'From lists' },
];

export const discoverUrl = (instance: string) => `/api/i/${encodeURIComponent(instance)}/api/v3/importlist/movie?includeRecommendations=true&includeTrending=true&includePopular=true`;

const flags: Record<Exclude<DiscoverFilter, 'all' | 'lists'>, string> = { recommendations: 'isRecommendation', trending: 'isTrending', popular: 'isPopular' };

export function discoverRaw(raw: Record<string, unknown>[], filter: DiscoverFilter): Record<string, unknown>[] {
  if (filter === 'all') return raw;
  if (filter === 'lists') return raw.filter((r) => Array.isArray(r.lists) && r.lists.length > 0);
  return raw.filter((r) => r[flags[filter]] === true);
}

export function discoverState(raw: Record<string, unknown>): 'added' | 'excluded' | 'new' {
  if (raw.isExisting === true) return 'added';
  return raw.isExcluded === true ? 'excluded' : 'new';
}
