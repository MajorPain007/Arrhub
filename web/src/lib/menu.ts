import { homeArea } from './apps.ts';
import { hrefFor, type AppRoute, type Area, type Route } from './router.ts';
import { t } from './i18n.ts';
import { pagesOf } from './settings.ts';

export type MenuItem = { label: string; area: Area; sub?: string; children?: MenuItem[] };

const item = (label: string, area: Area, sub?: string): MenuItem => (sub ? { label, area, sub } : { label, area });

const group = (label: string, area: Area, children: MenuItem[]): MenuItem => ({ label, area, children });

const pages = (type: string, group: 'settings' | 'system', arr: boolean) => pagesOf(type, group, arr).map((p) => item(p.label, group, p.key));

export function appMenu(type: string, arr = false): MenuItem[] {
  if (type === 'sonarr' || type === 'radarr') {
    return [
      group(type === 'sonarr' ? t('menu.series') : t('menu.movies'), 'library', [...(arr ? [] : [item(t('menu.library'), 'library')]), item(t('menu.addNew'), 'library', 'add'), item(t('menu.libraryImport'), 'library', 'import'), ...(type === 'radarr' ? [item(t('menu.collections'), 'library', 'collections'), item(t('menu.discover'), 'library', 'discover')] : [])]),
      item(t('menu.calendar'), 'calendar'),
      group(t('menu.activity'), 'activity', [item(t('menu.queue'), 'activity'), item(t('menu.history'), 'activity', 'history'), item(t('menu.blocklist'), 'activity', 'blocklist')]),
      group(t('menu.wanted'), 'wanted', [item(t('menu.missing'), 'wanted'), item(t('menu.cutoff'), 'wanted', 'cutoff')]),
      group(t('menu.settings'), 'settings', pages(type, 'settings', arr)),
      group(t('menu.system'), 'system', pages(type, 'system', arr)),
    ];
  }
  if (type === 'sabnzbd') {
    return [
      group(t('menu.activity'), 'activity', [item(t('menu.queue'), 'activity'), item(t('menu.history'), 'activity', 'history')]),
      group(t('menu.settings'), 'settings', pages(type, 'settings', arr)),
      group(t('menu.system'), 'system', pages(type, 'system', arr)),
    ];
  }
  if (type === 'prowlarr') {
    return [
      ...(arr ? [group(t('menu.indexers'), 'indexers', [item(t('menu.stats'), 'stats')])] : [item(t('menu.indexers'), 'indexers'), item(t('menu.stats'), 'stats')]),
      item(t('menu.search'), 'search'),
      item(t('menu.history'), 'history'),
      group(t('menu.settings'), 'settings', pages(type, 'settings', arr)),
      group(t('menu.system'), 'system', pages(type, 'system', arr)),
    ];
  }
  return [];
}

export function routeOf(id: string, m: MenuItem): AppRoute {
  return m.sub ? { page: 'app', id, area: m.area, sub: m.sub } : { page: 'app', id, area: m.area };
}

export function place(type: string, route: Route, arr = false): { area?: Area; sub: string } {
  if (route.page !== 'app') return { sub: '' };
  const area = route.area ?? homeArea(type);
  if (area === 'settings' || area === 'system') {
    const list = pagesOf(type, area, arr);
    const page = list.find((p) => p.parts.some((s) => s.key === route.sub)) ?? list[0];
    return { area, sub: page?.key ?? '' };
  }
  return { area, sub: route.sub ?? '' };
}

export function isActive(m: MenuItem, at: { area?: Area; sub: string }, group = false): boolean {
  if (group && m.children?.some((c) => c.area === at.area)) return true;
  return m.area === at.area && (group || (m.sub ?? '') === at.sub);
}

export type BarIcon = 'rss' | 'gauge' | 'history' | 'tv' | 'film' | 'calendar' | 'activity' | 'search' | 'settings' | 'server' | 'home' | 'logs' | 'diagnostics' | 'api';

export type BarEntry = { label: string; icon: BarIcon; href: string; active: boolean; queue?: string };

export type Bar = { items: BarEntry[]; more: BarEntry[]; moreActive: boolean };

const areaIcons: Record<Area, BarIcon> = { library: 'tv', calendar: 'calendar', activity: 'activity', wanted: 'search', stats: 'gauge', history: 'history', settings: 'settings', system: 'server', indexers: 'rss', search: 'search' };

const iconOf = (type: string, area: Area): BarIcon => (area === 'library' && type === 'radarr' ? 'film' : areaIcons[area]);

const barSize = 5;

function split(entries: BarEntry[]): Bar {
  const fits = entries.length <= barSize;
  const more = fits ? [] : entries.slice(barSize - 1);
  return { items: fits ? entries : entries.slice(0, barSize - 1), more, moreActive: more.some((e) => e.active) };
}

export function barOf(route: Route, app?: { id: string; type: string }): Bar {
  if (app) {
    const at = place(app.type, route);
    return split(appMenu(app.type).map((m) => ({ label: m.label, icon: iconOf(app.type, m.area), href: hrefFor(routeOf(app.id, m)), active: isActive(m, at, true), ...(m.area === 'activity' ? { queue: app.id } : {}) })));
  }
  const { top, bottom } = overviewSidebar(route);
  return split([...top, ...bottom]);
}

export function overviewSidebar(route: Route): { top: BarEntry[]; bottom: BarEntry[] } {
  const page = route.page;
  const entry = (label: string, icon: BarIcon, to: Route, queue?: string): BarEntry => ({ label, icon, href: hrefFor(to), active: to.page === page, ...(queue === undefined ? {} : { queue }) });
  return {
    top: [entry(t('menu.dashboard'), 'home', { page: 'overview' }), entry(t('menu.activity'), 'activity', { page: 'activity' }, ''), entry(t('menu.calendar'), 'calendar', { page: 'calendar' }), entry(t('menu.logs'), 'logs', { page: 'logs' })],
    bottom: [entry(t('menu.settings'), 'settings', { page: 'settings' }), entry(t('menu.diagnostics'), 'diagnostics', { page: 'diagnostics' }), entry(t('menu.api'), 'api', { page: 'api' })],
  };
}

export type SideLink = { label: string; href: string; active: boolean; queue?: string };

export type SideItem = SideLink & { icon: BarIcon; area: Area; children: SideLink[] };

export type SideApp = { id: string; type: string; name: string; href: string; active: boolean; open: boolean; items: SideItem[] };

export function sidebarOf(route: Route, apps: { id: string; type: string; name: string }[], arr = false): { arrhub: BarEntry[]; apps: SideApp[]; bottom: BarEntry[] } {
  const { top, bottom } = overviewSidebar(route);
  return {
    arrhub: top,
    bottom,
    apps: apps.map((a) => {
      const open = route.page === 'app' && route.id === a.id;
      const at = place(a.type, route, arr);
      const items = open
        ? appMenu(a.type, arr).map((m) => {
            const on = isActive(m, at, true);
            return { label: m.label, area: m.area, icon: iconOf(a.type, m.area), href: hrefFor(routeOf(a.id, m)), active: on, ...(m.area === 'activity' && !on ? { queue: a.id } : {}), children: on ? (m.children ?? []).map((c) => ({ label: c.label, href: hrefFor(routeOf(a.id, c)), active: isActive(c, at), ...(queueItem(c) ? { queue: a.id } : {}) })) : [] };
          })
        : [];
      return { ...a, href: hrefFor({ page: 'app', id: a.id }), active: open, open, items };
    }),
  };
}

const queueItem = (m: MenuItem): boolean => m.area === 'activity' && !m.sub;

export function segmentsOf(type: string, route: Route, id: string): SideLink[] {
  if (route.page !== 'app') return [];
  const at = place(type, route);
  const group = appMenu(type).find((m) => isActive(m, at, true) && m.children && m.area !== 'settings' && m.area !== 'system');
  return (group?.children ?? []).map((c) => ({ label: c.label, href: hrefFor(routeOf(id, c)), active: isActive(c, at), ...(queueItem(c) ? { queue: id } : {}) }));
}
