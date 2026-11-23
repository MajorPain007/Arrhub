import { homeArea } from './apps.ts';
import { hrefFor, type AppRoute, type Area, type Route } from './router.ts';
import { sectionsFor, systemSections } from './settings.ts';

export type MenuItem = { label: string; area: Area; sub?: string; children?: MenuItem[] };

const item = (label: string, area: Area, sub?: string): MenuItem => (sub ? { label, area, sub } : { label, area });

const group = (label: string, area: Area, children: MenuItem[]): MenuItem => ({ label, area, children });

export function appMenu(type: string): MenuItem[] {
  if (type === 'sonarr' || type === 'radarr') {
    return [
      group(type === 'sonarr' ? 'Series' : 'Movies', 'library', [item('Library', 'library'), item('Add New', 'library', 'add')]),
      item('Calendar', 'calendar'),
      group('Activity', 'activity', [item('Queue', 'activity'), item('History', 'activity', 'history'), item('Blocklist', 'activity', 'blocklist'), item('Manual Import', 'activity', 'import')]),
      group('Wanted', 'wanted', [item('Missing', 'wanted'), item('Cutoff Unmet', 'wanted', 'cutoff')]),
      group('Settings', 'settings', sectionsFor(type).map((s) => item(s.label, 'settings', s.key))),
      group('System', 'system', systemSections.map((s) => item(s.label, 'system', s.key))),
    ];
  }
  if (type === 'sabnzbd') return [group('Activity', 'activity', [item('Queue', 'activity'), item('History', 'activity', 'history')]), group('System', 'system', [item('Logs', 'system', 'logs')])];
  if (type === 'prowlarr') return [group('System', 'system', [item('Logs', 'system', 'logs')])];
  return [];
}

export function routeOf(id: string, m: MenuItem): AppRoute {
  return m.sub ? { page: 'app', id, area: m.area, sub: m.sub } : { page: 'app', id, area: m.area };
}

export function place(type: string, route: Route): { area?: Area; sub: string } {
  if (route.page !== 'app') return { sub: '' };
  const area = route.area ?? homeArea(type);
  const first = appMenu(type).find((m) => m.area === area)?.children?.[0];
  return { area, sub: route.sub ?? first?.sub ?? '' };
}

export function isActive(m: MenuItem, at: { area?: Area; sub: string }, group = false): boolean {
  return m.area === at.area && (group || (m.sub ?? '') === at.sub);
}

export type BarIcon = 'tv' | 'film' | 'calendar' | 'activity' | 'search' | 'settings' | 'server' | 'home' | 'logs' | 'diagnostics' | 'api';

export type BarEntry = { label: string; icon: BarIcon; href: string; active: boolean };

export type Bar = { items: BarEntry[]; more: BarEntry[]; moreActive: boolean };

const areaIcons: Record<Area, BarIcon> = { library: 'tv', calendar: 'calendar', activity: 'activity', wanted: 'search', settings: 'settings', system: 'server' };

const barSize = 5;

function split(entries: BarEntry[]): Bar {
  const fits = entries.length <= barSize;
  const more = fits ? [] : entries.slice(barSize - 1);
  return { items: fits ? entries : entries.slice(0, barSize - 1), more, moreActive: more.some((e) => e.active) };
}

export function barOf(route: Route, app?: { id: string; type: string }): Bar {
  if (app) {
    const at = place(app.type, route);
    return split(appMenu(app.type).map((m) => ({ label: m.label, icon: m.area === 'library' && app.type === 'radarr' ? 'film' : areaIcons[m.area], href: hrefFor(routeOf(app.id, m)), active: isActive(m, at, true) })));
  }
  const page = route.page === 'overview' || route.page === 'activity' || route.page === 'calendar' || route.page === 'logs' || route.page === 'settings' || route.page === 'diagnostics' || route.page === 'api' ? route.page : '';
  const entry = (label: string, icon: BarIcon, to: Route): BarEntry => ({ label, icon, href: hrefFor(to), active: to.page === page });
  return split([
    entry('Dashboard', 'home', { page: 'overview' }),
    entry('Activity', 'activity', { page: 'activity' }),
    entry('Calendar', 'calendar', { page: 'calendar' }),
    entry('Logs', 'logs', { page: 'logs' }),
    entry('Settings', 'settings', { page: 'settings' }),
    entry('Diagnostics', 'diagnostics', { page: 'diagnostics' }),
    entry('API', 'api', { page: 'api' }),
  ]);
}
