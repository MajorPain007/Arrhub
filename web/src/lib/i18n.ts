import { createSubscriber } from 'svelte/reactivity';
import { en } from '../lang/en.ts';
import { de } from '../lang/de.ts';

export type Text = string | { one: string; other: string };
export type Key = keyof typeof en;
export type Vars = Record<string, string | number>;

export const LANGS = ['en', 'de'] as const;
export type Lang = (typeof LANGS)[number];

export const texts: Record<Lang, Partial<Record<Key, Text>>> = { en, de };

const KEY = 'arrhub.lang';

function stored(storage: Pick<Storage, 'getItem'>): string | null {
  try {
    return storage.getItem(KEY);
  } catch {
    return null;
  }
}

export function langOf(storage: Pick<Storage, 'getItem'>, languages: readonly string[]): Lang {
  const choice = stored(storage);
  return LANGS.find((l) => l === choice) ?? (/^de(-|$)/i.test(languages[0] ?? '') ? 'de' : 'en');
}

export function saveLang(storage: Pick<Storage, 'setItem'>, lang: Lang): void {
  try {
    storage.setItem(KEY, lang);
  } catch {
    return;
  }
}

export function translate(lang: Lang, key: Key, vars: Vars = {}): string {
  const text = texts[lang][key] ?? en[key];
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

export function useLang(next: Lang): void {
  active = next;
  changed();
}

export function has(key: string): key is Key {
  return key in en;
}

export function t(key: Key, vars?: Vars): string {
  return translate(lang(), key, vars);
}
