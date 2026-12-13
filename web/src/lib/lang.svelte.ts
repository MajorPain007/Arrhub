import { request } from './api.ts';
import { noFormats, resolveFormats, useFormats, type AppFormats, type Formats } from './format.ts';
import { langOf, saveLang, translate, type Key, type Lang, type Vars } from './i18n.ts';

const state = $state({ lang: langOf(localStorage, navigator.languages) });
let saved: { choice: Formats; app: AppFormats | null } = { choice: noFormats, app: null };

function applyFormats() {
  useFormats(resolveFormats(saved.choice, saved.app, state.lang));
}

applyFormats();

export function lang(): Lang {
  return state.lang;
}

export function setLang(next: Lang): void {
  state.lang = next;
  saveLang(localStorage, next);
  document.documentElement.lang = next;
  applyFormats();
}

export type FormatsAnswer = Formats & { app: AppFormats | null };

export function setFormats(answer: FormatsAnswer): void {
  saved = { choice: answer, app: answer.app };
  applyFormats();
}

export async function loadFormats(): Promise<FormatsAnswer | null> {
  try {
    const answer = await request<FormatsAnswer>('GET', '/api/settings/formats');
    setFormats(answer);
    return answer;
  } catch {
    return null;
  }
}

export function t(key: Key, vars?: Vars): string {
  return translate(state.lang, key, vars);
}
