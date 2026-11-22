export type QItem = { id?: number; name?: string; quality?: { id: number; name: string }; items: QItem[]; allowed: boolean };
export type FormatItem = { format: number; name: string; score: number };
export type Profile = {
  id?: number;
  name: string;
  upgradeAllowed: boolean;
  cutoff: number;
  items: QItem[];
  formatItems?: FormatItem[];
  minFormatScore?: number;
  cutoffFormatScore?: number;
  minUpgradeFormatScore?: number;
  [key: string]: unknown;
};

export const itemId = (item: QItem): number => (item.items.length > 0 ? (item.id as number) : (item.quality as { id: number }).id);

export const itemName = (item: QItem): string => (item.items.length > 0 ? (item.name as string) : (item.quality as { name: string }).name);

export function moveItem(items: QItem[], index: number, direction: 'up' | 'down'): QItem[] {
  const target = direction === 'up' ? index + 1 : index - 1;
  const next = [...items];
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function setAllowed(items: QItem[], index: number, allowed: boolean): QItem[] {
  return items.map((item, i) => (i === index ? { ...item, allowed } : item));
}

export function cutoffChoices(items: QItem[]): { id: number; name: string }[] {
  return items.filter((i) => i.allowed).map((i) => ({ id: itemId(i), name: itemName(i) }));
}

export function withValidCutoff(profile: Profile): Profile {
  const choices = cutoffChoices(profile.items);
  if (choices.length === 0 || choices.some((c) => c.id === profile.cutoff)) return profile;
  return { ...profile, cutoff: choices[choices.length - 1].id };
}

export function setScore(profile: Profile, formatId: number, score: number): Profile {
  return { ...profile, formatItems: profile.formatItems?.map((f) => (f.format === formatId ? { ...f, score } : f)) };
}
