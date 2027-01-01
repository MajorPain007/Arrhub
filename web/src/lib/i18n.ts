import { createSubscriber } from 'svelte/reactivity';
import { de } from '../lang/de.ts';
import { en } from '../lang/en.ts';

export type Text = string | { one: string; other: string };
export type Key = keyof typeof en;
export type Vars = Record<string, string | number>;

export const texts = { en, de } satisfies Record<string, Record<Key, Text>>;

export type Lang = keyof typeof texts;

export const langNames: Record<Lang, string> = { en: 'English', de: 'Deutsch' };

export function translate(lang: Lang, key: Key, vars: Vars = {}): string {
  const text: Text = texts[lang][key];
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

export const has = (key: string): key is Key => key in en;

export const t = (key: Key, vars?: Vars): string => translate(lang(), key, vars);
