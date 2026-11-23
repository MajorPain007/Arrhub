import { homeArea } from './apps.ts';
import type { AppRoute, Area, Route } from './router.ts';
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
