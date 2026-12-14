import type { AppRoute, Area } from './router.ts';
import { prowlarrSections, sabSections, sabSystem, systemSections } from './settings.ts';

export type AppPage = 'library' | 'add' | 'libimport' | 'collections' | 'discover' | 'detail' | 'calendar' | 'queue' | 'history' | 'blocklist' | 'import' | 'wanted' | 'stats' | 'indexerhistory' | 'settings' | 'system' | 'indexers' | 'search';

const homes: Record<string, Area> = { sonarr: 'library', radarr: 'library', sabnzbd: 'activity', prowlarr: 'indexers' };

export const homeArea = (type: string): Area | undefined => homes[type];

export function pageOf(type: string, route: AppRoute): AppPage | null {
  const area = route.area ?? homeArea(type);
  const sub = route.sub ?? '';
  if (type === 'sonarr' || type === 'radarr') {
    if (area === 'library') return route.item ? 'detail' : sub === 'add' ? 'add' : sub === 'import' ? 'libimport' : type === 'radarr' && (sub === 'collections' || sub === 'discover') ? sub : 'library';
    if (area === 'activity') return sub === 'history' || sub === 'blocklist' || sub === 'import' ? sub : 'queue';
    return area === 'stats' || area === 'history' || area === 'indexers' || area === 'search' ? null : (area ?? null);
  }
  if (type === 'sabnzbd') {
    if (area === 'activity' && (sub === '' || sub === 'history')) return sub === 'history' ? 'history' : 'queue';
    if (area === 'settings' && (sub === '' || sabSections.some((s) => s.key === sub))) return 'settings';
    if (area === 'system' && (sub === '' || sabSystem.some((s) => s.key === sub))) return 'system';
    return null;
  }
  if (type === 'prowlarr' && (area === 'indexers' || area === 'search') && sub === '') return area;
  if (type === 'prowlarr' && area === 'stats' && sub === '') return 'stats';
  if (type === 'prowlarr' && area === 'history' && sub === '') return 'indexerhistory';
  if (type === 'prowlarr' && area === 'settings' && (sub === '' || prowlarrSections.some((s) => s.key === sub))) return 'settings';
  if (type === 'prowlarr' && area === 'system' && (sub === '' || systemSections.some((s) => s.key === sub))) return 'system';
  return null;
}

export const appIcons = { sonarr: 'tv', radarr: 'film', prowlarr: 'search', sabnzbd: 'download', seerr: 'inbox' } as const;

export function shortOf(i: { id: string; name: string; short: string }): string {
  if (i.short) return i.short;
  const words = [i.name, i.id].map((s) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean)).find((w) => w.length > 0) ?? [];
  const tail = words.at(-1) ?? '?';
  const last = /^\d{1,2}$/.test(tail) && words.length > 1 ? Array.from(words.at(-2)!).slice(0, 3 - tail.length).join('') + tail : Array.from(tail).slice(0, 3).join('');
  return last.charAt(0).toUpperCase() + last.slice(1);
}

export function shortLabels(list: { id: string; name: string; short: string }[]): string[] {
  const taken = new Set<string>();
  return list.map((i) => {
    let label = shortOf(i);
    if (taken.has(label)) {
      const digits = i.name.match(/\d{1,2}$/)?.[0] ?? i.id.match(/\d{1,2}$/)?.[0];
      const base = Array.from(label);
      let n = digits ? Number(digits) : 2;
      const make = () => base.slice(0, 3 - String(n).length).join('') + n;
      while (taken.has(make())) n++;
      label = make();
    }
    taken.add(label);
    return label;
  });
}
