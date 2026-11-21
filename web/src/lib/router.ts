export type Section = 'activity' | 'calendar' | 'instances' | 'settings' | 'diagnostics' | 'api';

export type Route = { page: Section } | { page: 'instance'; id: string } | { page: 'notfound' };

const sections: Section[] = ['activity', 'calendar', 'instances', 'settings', 'diagnostics', 'api'];
const instanceID = /^[a-z0-9_-]{1,32}$/;

export function parseHash(hash: string): Route {
  if (hash === '' || hash === '#' || hash === '#/') return { page: 'activity' };
  if (!hash.startsWith('#/')) return { page: 'notfound' };
  const parts = hash.slice(2).split('/');
  const page = sections.find((s) => s === parts[0]);
  if (page && parts.length === 1) return { page };
  if (parts[0] === 'instance' && parts.length === 2 && instanceID.test(parts[1])) return { page: 'instance', id: parts[1] };
  return { page: 'notfound' };
}

export function hrefFor(route: Route): string {
  return route.page === 'instance' ? `#/instance/${route.id}` : `#/${route.page}`;
}
