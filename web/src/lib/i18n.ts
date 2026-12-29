import { createSubscriber } from 'svelte/reactivity';
import { en } from '../lang/en.ts';
import { de } from '../lang/de.ts';
import { appKeys } from '../lang/apps.ts';

export type Text = string | { one: string; other: string };
export type Key = keyof typeof en;
export type Vars = Record<string, string | number>;

export type Lang = 'en' | 'de';

export const own: Record<Lang, Partial<Record<Key, Text>>> = { en, de };

const KEY = 'arrhub.lang';

function stored(storage: Pick<Storage, 'getItem'>): string | null {
  try {
    return storage.getItem(KEY);
  } catch {
    return null;
  }
}

export function langOf(storage: Pick<Storage, 'getItem'>, languages: readonly string[]): Lang {
  const kept = stored(storage);
  return kept === 'en' || kept === 'de' ? kept : /^de(-|$)/i.test(languages[0] ?? '') ? 'de' : 'en';
}

export function saveLang(storage: Pick<Storage, 'setItem'>, lang: Lang): void {
  try {
    storage.setItem(KEY, lang);
  } catch {
    return;
  }
}

export type AppTexts = Record<string, Record<string, string>>;

let fromApps: AppTexts = {};
let open = '';
let current: Record<string, string> = {};

const merge = () => (current = Object.assign({}, fromApps.prowlarr, fromApps.radarr, fromApps.sonarr, fromApps[open]));

function appText(key: Key): string | undefined {
  const names = (appKeys[key] ?? '').split('|');
  const hit = (texts: Record<string, string> = {}) => names.map((n) => texts[n]).find(Boolean);
  return hit(fromApps[open]) ?? hit(current);
}

export function translate(lang: Lang, key: Key, vars: Vars = {}): string {
  const text = (appText(key) ?? own[lang][key] ?? en[key]) as Text;
  const form = typeof text === 'string' ? text : new Intl.PluralRules(lang).select(Number(vars.count)) === 'one' ? text.one : text.other;
  return form.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all));
}

let active: Lang = 'en';
let changed = () => {};
const track = createSubscriber((update) => {
  changed = update;
  return () => (changed = () => {});
});

export function lang(): Lang {
  track();
  return active;
}

export function useLang(next: Lang, texts: AppTexts = {}): void {
  active = next;
  fromApps = texts;
  merge();
  changed();
}

export function useApp(type = ''): void {
  if (type === open) return;
  open = type;
  merge();
  changed();
}

export function has(key: string): key is Key {
  return key in en;
}

export function t(key: Key, vars?: Vars): string {
  return translate(lang(), key, vars);
}
