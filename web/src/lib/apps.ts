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

export const appIcons = { sonarr: 'tv', radarr: 'film', prowlarr: 'search', sabnzbd: 'download', seerr: 'inbox' } as const;

export function shortOf(i: { id: string; name: string; short: string }): string {
  if (i.short) return i.short;
  const words = [i.name, i.id].map((s) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean)).find((w) => w.length > 0);
  const last = Array.from(words?.at(-1) ?? '?').slice(0, 3).join('');
  return last.charAt(0).toUpperCase() + last.slice(1);
}
