import { prowlarrSections, sabSections, sections as settingsSections, systemSections } from './settings.ts';

export type Section = 'activity' | 'calendar' | 'instances' | 'logs' | 'settings' | 'diagnostics' | 'api';

export type Area = 'library' | 'calendar' | 'activity' | 'wanted' | 'stats' | 'history' | 'settings' | 'system' | 'indexers' | 'search';

export type AppRoute = { page: 'app'; id: string; area?: Area; sub?: string; item?: number; episode?: number; term?: string };

export type Route = { page: 'overview' } | { page: Exclude<Section, 'activity'> } | { page: 'activity'; sub?: 'history' } | AppRoute | { page: 'notfound' };

const sections: Section[] = ['activity', 'calendar', 'instances', 'logs', 'settings', 'diagnostics', 'api'];
const instanceID = /^[a-z0-9_-]{1,32}$/;
const itemID = /^[1-9][0-9]{0,8}$/;

export const subAreas: Record<Area, readonly string[]> = {
  library: ['add', 'import', 'collections', 'discover'],
  calendar: [],
  activity: ['history', 'blocklist', 'import'],
  wanted: ['cutoff'],
  stats: [],
  history: [],
  settings: [...new Set([...settingsSections, ...sabSections, ...prowlarrSections].map((s) => s.key))],
  system: systemSections.map((s) => s.key),
  indexers: [],
  search: [],
};

const isArea = (s: string): s is Area => Object.hasOwn(subAreas, s);

export function parseHash(hash: string): Route {
  if (hash === '' || hash === '#' || hash === '#/') return { page: 'overview' };
  if (!hash.startsWith('#/')) return { page: 'notfound' };
  const [path, query] = hash.slice(2).split('?', 2);
  const parts = path.split('/');
  const page = sections.find((s) => s === parts[0]);
  if (page && parts.length === 1 && query === undefined) return { page };
  if (page === 'activity' && parts.length === 2 && parts[1] === 'history' && query === undefined) return { page, sub: 'history' };
  if (parts[0] !== 'app' || parts.length < 2 || parts.length > 4 || !instanceID.test(parts[1])) return { page: 'notfound' };
  const [, id, area, sub] = parts;
  if (area === undefined) return query === undefined ? { page: 'app', id } : { page: 'notfound' };
  if (!isArea(area)) return { page: 'notfound' };
  if (sub === undefined) return query === undefined ? { page: 'app', id, area } : { page: 'notfound' };
  if (area === 'library' && sub === 'add') {
    const params = new URLSearchParams(query ?? '');
    if ([...params.keys()].some((k) => k !== 'q')) return { page: 'notfound' };
    const term = params.get('q');
    return term ? { page: 'app', id, area, sub, term } : { page: 'app', id, area, sub };
  }
  if (area === 'library' && itemID.test(sub)) {
    if (query === undefined) return { page: 'app', id, area, item: Number(sub) };
    const ep = /^episode=([1-9][0-9]{0,8})$/.exec(query);
    return ep ? { page: 'app', id, area, item: Number(sub), episode: Number(ep[1]) } : { page: 'notfound' };
  }
  if (query !== undefined) return { page: 'notfound' };
  return subAreas[area].includes(sub) ? { page: 'app', id, area, sub } : { page: 'notfound' };
}

export function hrefFor(route: Route): string {
  if (route.page === 'overview') return '#/';
  if (route.page === 'activity' && route.sub) return `#/activity/${route.sub}`;
  if (route.page !== 'app') return `#/${route.page}`;
  const tail = [route.area, route.sub, route.item].filter((p) => p !== undefined).join('/');
  const query = route.term ? `?q=${encodeURIComponent(route.term)}` : route.episode ? `?episode=${route.episode}` : '';
  return `#/app/${route.id}${tail ? `/${tail}` : ''}${query}`;
}

export const detailHref = (instance: string, item: number) => hrefFor({ page: 'app', id: instance, area: 'library', item });

const movedSettings = new Map([['blocklist', 'activity/blocklist'], ['system', 'system/status'], ...systemSections.map((s): [string, string] => [s.key, `system/${s.key}`])]);

export function legacyTarget(hash: string): string | null {
  const m = /^#\/instance\/([a-z0-9_-]{1,32})(?:\/([^?]*))?(\?.*)?$/.exec(hash);
  if (!m) return null;
  const [, id, rest = '', query = ''] = m;
  const parts = rest.split('/');
  let target: string;
  if (rest === '') target = '';
  else if (itemID.test(rest)) target = `library/${rest}`;
  else if (rest === 'add') target = `library/add${query}`;
  else if (rest === 'wanted' || rest === 'settings') target = rest;
  else if (rest === 'import') target = 'activity/import';
  else if (parts[0] === 'settings' && parts.length === 2) target = movedSettings.get(parts[1]) ?? rest;
  else return null;
  const to = `#/app/${id}${target ? `/${target}` : ''}`;
  return parseHash(to).page === 'notfound' ? null : to;
}
