import type { AppRoute, Area } from './router.ts';

export type AppPage = 'library' | 'add' | 'detail' | 'calendar' | 'queue' | 'history' | 'blocklist' | 'import' | 'wanted' | 'settings' | 'system' | 'logs';

const homes: Record<string, Area> = { sonarr: 'library', radarr: 'library', sabnzbd: 'activity', prowlarr: 'system' };

export const homeArea = (type: string): Area | undefined => homes[type];

export function pageOf(type: string, route: AppRoute): AppPage | null {
  const area = route.area ?? homeArea(type);
  const sub = route.sub ?? '';
  if (type === 'sonarr' || type === 'radarr') {
    if (area === 'library') return route.item ? 'detail' : sub === 'add' ? 'add' : 'library';
    if (area === 'activity') return sub === 'history' || sub === 'blocklist' || sub === 'import' ? sub : 'queue';
    return area ?? null;
  }
  if (type === 'sabnzbd' && area === 'activity' && (sub === '' || sub === 'history')) return sub === 'history' ? 'history' : 'queue';
  if ((type === 'sabnzbd' || type === 'prowlarr') && area === 'system' && (sub === '' || sub === 'logs')) return 'logs';
  return null;
}
