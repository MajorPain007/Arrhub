import type { LibItem, SearchList } from './library.ts';
import { t } from './i18n.ts';
import { hrefFor } from './router.ts';

export type SearchHit = { instance: string; name: string; type: 'sonarr' | 'radarr'; id: number; title: string; year: number };

const byTitle = (a: SearchHit, b: SearchHit) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });

export function searchHits(lists: SearchList[], query: string, limit = 8, current = ''): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits = lists.flatMap((l) =>
    l.items.filter((i: LibItem) => i.title.toLowerCase().includes(q)).map((i) => ({ instance: l.instance, name: l.name, type: l.type, id: i.id, title: i.title, year: i.year })),
  );
  const starts = (h: SearchHit) => h.title.toLowerCase().startsWith(q);
  const rank = (h: SearchHit) => (h.instance === current ? 0 : 2) + (starts(h) ? 0 : 1);
  return hits.sort((a, b) => rank(a) - rank(b) || byTitle(a, b)).slice(0, limit);
}

export function moveActive(active: number, key: 'ArrowDown' | 'ArrowUp', count: number): number {
  if (count === 0) return -1;
  if (key === 'ArrowDown') return active + 1 >= count ? 0 : active + 1;
  return active <= 0 ? count - 1 : active - 1;
}

type Focus = { tagName?: string; isContentEditable?: boolean } | null;

export const typing = (at: Focus): boolean => !!at && (/^(?:INPUT|TEXTAREA|SELECT)$/.test(at.tagName ?? '') || !!at.isContentEditable);

export const focusesSearch = (e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; target: Focus }): boolean => ['s', '/'].includes(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target);

export function addTargets(instances: { id: string; type: string; name: string }[], term: string): { instance: string; name: string; href: string }[] {
  return instances
    .filter((i) => i.type === 'sonarr' || i.type === 'radarr')
    .map((i) => ({ instance: i.id, name: i.name, href: hrefFor({ page: 'app', id: i.id, area: 'library', sub: 'add', term: term.trim() }) }));
}

export function libraryCache<T>(load: () => Promise<T>, ttlMs: number, now: () => number = Date.now): () => Promise<T> {
  let value: Promise<T> | undefined;
  let at = 0;
  return () => {
    if (!value || now() - at >= ttlMs) {
      at = now();
      const mine = load();
      value = mine;
      mine.catch(() => {
        if (value === mine) value = undefined;
      });
    }
    return value;
  };
}

export function partialNote(failed: number, total: number): string {
  if (failed === 0) return '';
  return `${t('health.err')} (${failed}/${total})`;
}
