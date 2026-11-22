import { sections as settingsSections } from './settings.ts';

export type Section = 'activity' | 'calendar' | 'instances' | 'logs' | 'settings' | 'diagnostics' | 'api';

export type Route = { page: Section } | { page: 'instance'; id: string; view?: 'wanted' | 'add' | 'import' | 'settings'; area?: string; item?: number; term?: string } | { page: 'notfound' };

const sections: Section[] = ['activity', 'calendar', 'instances', 'logs', 'settings', 'diagnostics', 'api'];
const instanceID = /^[a-z0-9_-]{1,32}$/;

export function parseHash(hash: string): Route {
  if (hash === '' || hash === '#' || hash === '#/') return { page: 'activity' };
  if (!hash.startsWith('#/')) return { page: 'notfound' };
  const [path, query] = hash.slice(2).split('?', 2);
  const parts = path.split('/');
  if (query !== undefined && !(parts[0] === 'instance' && parts[2] === 'add' && parts.length === 3)) return { page: 'notfound' };
  const page = sections.find((s) => s === parts[0]);
  if (page && parts.length === 1) return { page };
  if (parts[0] === 'instance' && parts.length === 4 && parts[2] === 'settings' && instanceID.test(parts[1])) {
    const area = settingsSections.find((a) => a.key === parts[3]);
    if (area) return { page: 'instance', id: parts[1], view: 'settings', area: area.key };
  }
  if (parts[0] === 'instance' && parts.length >= 2 && parts.length <= 3 && instanceID.test(parts[1])) {
    if (parts.length === 2) return { page: 'instance', id: parts[1] };
    if (parts[2] === 'add') {
      const term = new URLSearchParams(query).get('q');
      return term ? { page: 'instance', id: parts[1], view: 'add', term } : { page: 'instance', id: parts[1], view: 'add' };
    }
    if (parts[2] === 'wanted' || parts[2] === 'import' || parts[2] === 'settings') return { page: 'instance', id: parts[1], view: parts[2] };
    if (/^[1-9][0-9]{0,8}$/.test(parts[2])) return { page: 'instance', id: parts[1], item: Number(parts[2]) };
  }
  return { page: 'notfound' };
}

export function hrefFor(route: Route): string {
  if (route.page !== 'instance') return `#/${route.page}`;
  return `#/instance/${route.id}${route.view ? `/${route.view}` : ''}${route.area ? `/${route.area}` : ''}${route.item ? `/${route.item}` : ''}${route.term ? `?q=${encodeURIComponent(route.term)}` : ''}`;
}
