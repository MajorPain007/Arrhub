import type { Instance } from './instances.ts';

const KEY = 'arrhub.pages';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export type Page = { page: 'settings' } | { page: 'app'; id: string };

export function pageOf(hash: string): Page {
  const id = /^#\/app\/([a-z0-9_-]{1,32})(?:[/?]|$)/.exec(hash)?.[1];
  return hash === '#/settings' ? { page: 'settings' } : { page: 'app', id: id ?? '' };
}

export const rootOf = (id: string): string => `/app/${id}/`;

function kept(storage: Store): Record<string, string> {
  try {
    return JSON.parse(storage.getItem(KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export function startOf(storage: Store, id: string): string {
  const page = kept(storage)[id];
  return page?.startsWith(rootOf(id)) ? page : rootOf(id);
}

export function keepPages(storage: Store, frames: Iterable<[Instance['id'], string]>): void {
  storage.setItem(KEY, JSON.stringify({ ...kept(storage), ...Object.fromEntries(frames) }));
}
