import type { Filter, Named, Tag } from './library.ts';
import type { ArrType } from './wanted.ts';
import { t } from './i18n.ts';

export type Conditions = Pick<Filter, 'monitored' | 'missing' | 'status' | 'profile' | 'tag' | 'extra'>;
export type StoredConditions = Omit<Conditions, 'profile' | 'tag' | 'extra'> & { profile: string | number; tag: string | number; extra?: Conditions['extra'] };
export type CustomFilter = { id: string; name: string; conditions: StoredConditions };

export const filtersKey = (type: ArrType) => `arrhub.filters.${type}`;

export const conditionsOf = (f: Filter): Conditions => ({ monitored: f.monitored, missing: f.missing, status: f.status, profile: f.profile, tag: f.tag, extra: f.extra });

export const applyConditions = (current: Filter, c: Conditions): Filter => ({ ...current, ...c });

export const sameConditions = (a: Conditions, b: Conditions): boolean =>
  a.monitored === b.monitored && a.missing === b.missing && a.status === b.status && a.profile === b.profile && a.tag === b.tag && a.extra === b.extra;

const nameOrId = (v: unknown): boolean => typeof v === 'string' || Number.isInteger(v);

const extras = ['', 'wanted', 'cutoff', 'downloaded'];

const validConditions = (c: Partial<StoredConditions> | null | undefined): c is StoredConditions =>
  !!c && ['all', 'yes', 'no'].includes(c.monitored as string) && typeof c.missing === 'boolean' && typeof c.status === 'string' && nameOrId(c.profile) && nameOrId(c.tag) && (c.extra === undefined || extras.includes(c.extra));

export function parseFilters(raw: string | null): CustomFilter[] {
  let list: unknown;
  try {
    list = JSON.parse(raw ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list
    .filter((f): f is CustomFilter => !!f && typeof f.id === 'string' && f.id !== '' && typeof f.name === 'string' && f.name.trim() !== '' && validConditions(f.conditions))
    .map((f) => ({ id: f.id, name: f.name, conditions: { monitored: f.conditions.monitored, missing: f.conditions.missing, status: f.conditions.status, profile: f.conditions.profile, tag: f.conditions.tag, extra: f.conditions.extra ?? '' } }));
}

export function saveFilter(list: CustomFilter[], name: string, conditions: StoredConditions, id?: string): CustomFilter[] {
  const label = name.trim();
  if (!label) throw new Error(t('filter.noName'));
  if (list.some((f) => f.id !== id && f.name.toLowerCase() === label.toLowerCase())) throw new Error(t('filter.exists'));
  const entry = { id: id ?? crypto.randomUUID(), name: label, conditions: { ...conditions } };
  return id && list.some((f) => f.id === id) ? list.map((f) => (f.id === id ? entry : f)) : [...list, entry];
}

export const removeFilter = (list: CustomFilter[], id: string): CustomFilter[] => list.filter((f) => f.id !== id);

const nameOf = <T extends { id: number }>(id: number, list: T[], label: (t: T) => string): string => {
  const hit = list.find((t) => t.id === id);
  return hit ? label(hit) : '';
};

const idOf = <T extends { id: number }>(stored: string | number, list: T[], label: (t: T) => string): number => {
  if (stored === '' || stored === 0) return 0;
  return list.find((t) => label(t) === stored)?.id ?? -1;
};

const profileLabel = (p: Named) => p.name;
const tagLabel = (t: Tag) => t.label;

export const toStored = (c: Conditions, profiles: Named[], tags: Tag[], kept?: StoredConditions): StoredConditions => ({
  ...c,
  profile: c.profile === -1 && kept ? kept.profile : nameOf(c.profile, profiles, profileLabel),
  tag: c.tag === -1 && kept ? kept.tag : nameOf(c.tag, tags, tagLabel),
});

export const fromStored = (s: StoredConditions, profiles: Named[], tags: Tag[]): Conditions => ({
  ...s,
  extra: s.extra ?? '',
  profile: idOf(s.profile, profiles, profileLabel),
  tag: idOf(s.tag, tags, tagLabel),
});

const migrated = <T extends { id: number }>(stored: string | number, list: T[], label: (t: T) => string): string | number =>
  typeof stored === 'number' ? (stored === 0 ? '' : nameOf(stored, list, label) || stored) : stored;

export const migrateFilters = (list: CustomFilter[], profiles: Named[], tags: Tag[]): CustomFilter[] =>
  list.map((f) => ({ ...f, conditions: { ...f.conditions, profile: migrated(f.conditions.profile, profiles, profileLabel), tag: migrated(f.conditions.tag, tags, tagLabel) } }));
