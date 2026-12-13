import { request } from './api.ts';
import { noFormats, resolveFormats, useFormats, type AppFormats, type Formats } from './format.ts';
import { lang, langOf, saveLang, useLang, type Lang } from './i18n.ts';

export type FormatsAnswer = Formats & { app: AppFormats | null };

let saved: FormatsAnswer = { ...noFormats, app: null };

function show(next: Lang) {
  useLang(next);
  document.documentElement.lang = next;
  useFormats(resolveFormats(saved, saved.app, next));
}

export function startLang(): void {
  show(langOf(localStorage, navigator.languages));
}

export function setLang(next: Lang): void {
  saveLang(localStorage, next);
  show(next);
}

export function setFormats(answer: FormatsAnswer): void {
  saved = answer;
  show(lang());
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
