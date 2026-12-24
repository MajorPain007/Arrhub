import { t } from './i18n.ts';

export type QItem = { id?: number; name?: string; quality?: { id: number; name: string }; items: QItem[]; allowed: boolean };
export type Language = { id: number; name: string };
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
  language?: Language;
  [key: string]: unknown;
};

export const itemId = (item: QItem): number => (item.items.length > 0 ? (item.id as number) : (item.quality as { id: number }).id);

export const itemName = (item: QItem): string => (item.items.length > 0 ? (item.name as string) : (item.quality as { name: string }).name);

export const itemKey = (item: QItem): string => (item.items.length > 0 ? `g${item.id}` : `q${itemId(item)}`);

export function moveTo(items: QItem[], from: number, to: number): QItem[] {
  const next = [...items];
  if (from < 0 || from >= items.length || to < 0 || to >= items.length) return next;
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

const withAllowed = (item: QItem, allowed: boolean): QItem => ({ ...item, allowed, items: item.items.map((m) => ({ ...m, allowed })) });

export function setAllowed(items: QItem[], index: number, allowed: boolean): QItem[] {
  return items.map((item, i) => (i === index ? withAllowed(item, allowed) : item));
}

export const nextGroupId = (items: QItem[]): number => Math.max(999, ...items.filter((i) => i.items.length > 0).map((i) => i.id as number)) + 1;

export function groupError(count: number, name: string): string {
  if (count < 2) return t('qp.twoQualities');
  if (name.trim() === '') return t('qp.groupName');
  return '';
}

const isGroup = (item: QItem, id: number): boolean => item.items.length > 0 && item.id === id;

function bestAllowed(members: QItem[]): number | undefined {
  const best = members.filter((m) => m.allowed).pop();
  return best && itemId(best);
}

export function createGroup(profile: Profile, qualityIds: number[], name: string): Profile {
  const chosen = profile.items.filter((i) => i.items.length === 0 && qualityIds.includes(itemId(i)));
  const first = profile.items.indexOf(chosen[0]);
  const allowed = chosen.some((i) => i.allowed);
  const id = nextGroupId(profile.items);
  const group: QItem = { id, name: name.trim(), items: chosen.map((m) => ({ ...m, allowed })), allowed };
  const rest = profile.items.filter((i) => !chosen.includes(i));
  const cutoff = chosen.some((i) => itemId(i) === profile.cutoff) ? id : profile.cutoff;
  return { ...profile, cutoff, items: [...rest.slice(0, first), group, ...rest.slice(first)] };
}

export function putInto(profile: Profile, qualityId: number, groupId: number): Profile {
  const from = profile.items.findIndex((i) => i.items.length === 0 && itemId(i) === qualityId);
  const at = profile.items.findIndex((i) => isGroup(i, groupId));
  if (from < 0 || at < 0) return profile;
  const group = profile.items[at];
  const member = { ...profile.items[from], allowed: group.allowed };
  const joined = { ...group, items: from < at ? [member, ...group.items] : [...group.items, member] };
  const cutoff = profile.cutoff === qualityId ? groupId : profile.cutoff;
  return { ...profile, cutoff, items: profile.items.flatMap((i, n) => (n === from ? [] : n === at ? [joined] : [i])) };
}

export const renameGroup = (profile: Profile, groupId: number, name: string): Profile => ({
  ...profile,
  items: profile.items.map((i) => (isGroup(i, groupId) ? { ...i, name } : i)),
});

export function ungroup(profile: Profile, groupId: number): Profile {
  const group = profile.items.find((i) => isGroup(i, groupId));
  if (!group) return profile;
  const members = group.items.map((m) => ({ ...m, allowed: group.allowed }));
  const cutoff = profile.cutoff === groupId ? (bestAllowed(members) ?? profile.cutoff) : profile.cutoff;
  return { ...profile, cutoff, items: profile.items.flatMap((i) => (i === group ? members : [i])) };
}

export function takeOut(profile: Profile, groupId: number, qualityId: number): Profile {
  const group = profile.items.find((i) => isGroup(i, groupId));
  const member = group?.items.find((m) => itemId(m) === qualityId);
  if (!group || !member) return profile;
  const left = group.items.filter((m) => m !== member);
  if (left.length < 2) return ungroup(profile, groupId);
  const out = { ...member, allowed: group.allowed };
  return { ...profile, items: profile.items.flatMap((i) => (i === group ? [{ ...group, items: left }, out] : [i])) };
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
