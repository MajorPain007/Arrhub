import { langOf, saveLang, translate, type Key, type Lang, type Vars } from './i18n.ts';

const state = $state({ lang: langOf(localStorage, navigator.languages) });

export function lang(): Lang {
  return state.lang;
}

export function setLang(next: Lang): void {
  state.lang = next;
  saveLang(localStorage, next);
  document.documentElement.lang = next;
}

export function t(key: Key, vars?: Vars): string {
  return translate(state.lang, key, vars);
}
