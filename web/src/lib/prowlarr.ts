import { dateTimeText, locale } from './format.ts';
import { has, t, type Key } from './i18n.ts';
import type { Provider } from './providers.ts';

export type IndexerStatus = { indexerId: number; disabledTill?: string };

export type IndexerLists = { statuses: IndexerStatus[]; profiles: { id: number; name: string }[]; tags: { id: number; label: string }[] };

export function protocolText(p: string): string {
  const key = `prowlarr.protocol.${p}`;
  return has(key) ? t(key) : p;
}

export const statesOf = ['enabled', 'redirected', 'disabled', 'failing'] as const;

export type IndexerSort = 'state' | 'name' | 'added' | 'profile' | 'priority' | 'protocol' | 'privacy' | 'id';

type Tree = { id: number; name?: string; subCategories?: Tree[] };

export type IndexerRow = {
  id: number;
  name: string;
  state: (typeof statesOf)[number];
  until: string;
  protocol: string;
  privacy: string;
  privacyTone: string;
  priority: number;
  profile: string;
  added: string;
  categories: string[];
  tree: { id: number; name: string; sub: boolean }[];
  site: string;
  provider: Provider;
};

const tones: Record<string, string> = { private: 'info', semiPrivate: 'warn', public: 'err' };

export const toneOf = (privacy: unknown): string => tones[String(privacy)] ?? '';

type Capabilities = { categories?: Tree[]; supportsRawSearch?: boolean; searchParams?: string[]; tvSearchParams?: string[]; movieSearchParams?: string[]; bookSearchParams?: string[]; musicSearchParams?: string[] };

const capabilities = (p: Provider): Capabilities => (p.capabilities ?? {}) as Capabilities;

const treeOf = (p: Provider): Tree[] => (capabilities(p).categories ?? []).filter((c) => c.id < 100000);

export const categoriesOf = (p: Provider): string[] => [...new Set(treeOf(p).map((c) => c.name ?? '').filter(Boolean))].sort();

export function indexerRows(items: Provider[], lists: IndexerLists, now = Date.now()): IndexerRow[] {
  return items.map((p) => {
    const till = Date.parse(lists.statuses.find((s) => s.indexerId === p.id)?.disabledTill ?? '');
    return {
      id: p.id!,
      name: p.name,
      state: p.enable !== true ? 'disabled' : till > now ? 'failing' : p.redirect ? 'redirected' : 'enabled',
      until: p.enable === true && till > now ? t('prowlarr.disabledTill', { time: dateTimeText(new Date(till)) }) : '',
      protocol: String(p.protocol ?? ''),
      privacy: privacyText(String(p.privacy ?? '')),
      privacyTone: toneOf(p.privacy),
      priority: Number(p.priority ?? 0),
      profile: lists.profiles.find((x) => x.id === p.appProfileId)?.name ?? '',
      added: String(p.added ?? ''),
      categories: categoriesOf(p),
      tree: treeOf(p).flatMap((c) => [{ id: c.id, name: c.name ?? '', sub: false }, ...(c.subCategories ?? []).map((x) => ({ id: x.id, name: x.name ?? '', sub: true }))]),
      site: String((p.indexerUrls as string[] | undefined)?.[0] ?? ''),
      provider: p,
    };
  });
}

export function sortIndexers(rows: IndexerRow[], key: IndexerSort, ascending: boolean): IndexerRow[] {
  const sign = ascending ? 1 : -1;
  return [...rows].sort((a, b) => sign * String(a[key]).localeCompare(String(b[key]), undefined, { numeric: true, sensitivity: 'base' }) || a.name.localeCompare(b.name));
}

export const indexerColumns = () =>
  [
    { key: 'id', label: t('prowlarr.col.id') },
    { key: 'name', label: t('prowlarr.col.name') },
    { key: 'protocol', label: t('prowlarr.protocol') },
    { key: 'privacy', label: t('prowlarr.privacy') },
    { key: 'priority', label: t('prov.priority') },
    { key: 'profile', label: t('prowlarr.sort.profile') },
    { key: 'added', label: t('prowlarr.sort.added') },
    { key: 'categories', label: t('psearch.categories') },
  ] as const;

export function capabilityRows(p: Provider): { key: string; text?: string; values: string[] }[] {
  const c = capabilities(p);
  return [
    { key: 'raw', text: t(c.supportsRawSearch ? 'arr.yes' : 'arr.no'), values: [] },
    { key: 'search', values: c.searchParams ?? [] },
    { key: 'tv', values: c.tvSearchParams ?? [] },
    { key: 'movie', values: c.movieSearchParams ?? [] },
    { key: 'book', values: c.bookSearchParams ?? [] },
    { key: 'music', values: c.musicSearchParams ?? [] },
  ];
}

export type DefinitionFilter = { term: string; protocol: string; language: string; privacy: string; category: string };

export function pickDefinitions(list: Provider[], f: DefinitionFilter): Provider[] {
  const term = f.term.trim().toLowerCase();
  return list.filter((d) => String(d.name ?? '').toLowerCase().includes(term) && (!f.protocol || d.protocol === f.protocol) && (!f.language || d.language === f.language) && (!f.privacy || d.privacy === f.privacy) && (!f.category || categoriesOf(d).includes(f.category)));
}

export const languagesOf = (list: Provider[]): string[] => [...new Set(list.map((d) => String(d.language ?? '')).filter(Boolean))].sort();

export const privacies = ['public', 'semiPrivate', 'private'];

export const privacyText = (p: string): string => (privacies.includes(p) ? t(`prowlarr.privacy.${p}` as Key) : p);

export function newIndexer(definition: Provider, profiles: IndexerLists['profiles']): Provider {
  return { ...definition, enable: definition.supportsRss === true, appProfileId: definition.appProfileId || profiles[0]?.id || 0 };
}

export const protocols = ['usenet', 'torrent'];

export function languageText(code: string): string {
  try {
    return new Intl.DisplayNames([locale()], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function sortDefinitions(list: Provider[], key: string, up: boolean): Provider[] {
  const compare = (a: Provider, b: Provider, k: string) => String(a[k] ?? '').localeCompare(String(b[k] ?? ''), undefined, { sensitivity: 'base' });
  return [...list].sort((a, b) => (up ? 1 : -1) * compare(a, b, key) || compare(a, b, 'name'));
}
