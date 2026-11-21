export type Section = 'activity' | 'calendar' | 'instances' | 'settings' | 'diagnostics' | 'api';

export type Route = { page: Section } | { page: 'instance'; id: string; view?: 'wanted' | 'add' | 'import'; item?: number } | { page: 'notfound' };

const sections: Section[] = ['activity', 'calendar', 'instances', 'settings', 'diagnostics', 'api'];
const instanceID = /^[a-z0-9_-]{1,32}$/;

export function parseHash(hash: string): Route {
  if (hash === '' || hash === '#' || hash === '#/') return { page: 'activity' };
  if (!hash.startsWith('#/')) return { page: 'notfound' };
  const parts = hash.slice(2).split('/');
  const page = sections.find((s) => s === parts[0]);
  if (page && parts.length === 1) return { page };
  if (parts[0] === 'instance' && parts.length >= 2 && parts.length <= 3 && instanceID.test(parts[1])) {
    if (parts.length === 2) return { page: 'instance', id: parts[1] };
    if (parts[2] === 'wanted' || parts[2] === 'add' || parts[2] === 'import') return { page: 'instance', id: parts[1], view: parts[2] };
    if (/^[1-9][0-9]{0,8}$/.test(parts[2])) return { page: 'instance', id: parts[1], item: Number(parts[2]) };
  }
  return { page: 'notfound' };
}

export function hrefFor(route: Route): string {
  if (route.page !== 'instance') return `#/${route.page}`;
  return `#/instance/${route.id}${route.view ? `/${route.view}` : ''}${route.item ? `/${route.item}` : ''}`;
}
