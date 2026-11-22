import type { Filter } from './library.ts';
import type { ArrType } from './wanted.ts';

export type Conditions = Pick<Filter, 'monitored' | 'missing' | 'status' | 'profile' | 'tag'>;
export type CustomFilter = { id: string; name: string; conditions: Conditions };

export const filtersKey = (type: ArrType) => `arrhub.filters.${type}`;

export const conditionsOf = (f: Filter): Conditions => ({ monitored: f.monitored, missing: f.missing, status: f.status, profile: f.profile, tag: f.tag });

export const applyConditions = (current: Filter, c: Conditions): Filter => ({ ...current, ...c });

export const sameConditions = (a: Conditions, b: Conditions): boolean =>
  a.monitored === b.monitored && a.missing === b.missing && a.status === b.status && a.profile === b.profile && a.tag === b.tag;

const validConditions = (c: Partial<Conditions> | null | undefined): c is Conditions =>
  !!c && ['all', 'yes', 'no'].includes(c.monitored as string) && typeof c.missing === 'boolean' && typeof c.status === 'string' && Number.isInteger(c.profile) && Number.isInteger(c.tag);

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
    .map((f) => ({ id: f.id, name: f.name, conditions: conditionsOf(f.conditions as Filter) }));
}

export function saveFilter(list: CustomFilter[], name: string, conditions: Conditions, id?: string): CustomFilter[] {
  const label = name.trim();
  if (!label) throw new Error('Give the filter a name');
  if (list.some((f) => f.id !== id && f.name.toLowerCase() === label.toLowerCase())) throw new Error('A filter with this name already exists');
  const entry = { id: id ?? crypto.randomUUID(), name: label, conditions: { ...conditions } };
  return id && list.some((f) => f.id === id) ? list.map((f) => (f.id === id ? entry : f)) : [...list, entry];
}

export const removeFilter = (list: CustomFilter[], id: string): CustomFilter[] => list.filter((f) => f.id !== id);
