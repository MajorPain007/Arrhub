import { request } from './api.ts';
import { noFormats, resolveFormats, systemFormats, useFormats, type Formats } from './format.ts';
import { lang, langOf, saveLang, useLang, type Lang } from './i18n.ts';

const system = systemFormats();
let saved: Formats = noFormats;

function show(next: Lang) {
  useLang(next);
  document.documentElement.lang = next;
  useFormats(resolveFormats(saved, system, next));
}

export function startLang(): void {
  show(langOf(localStorage, navigator.languages));
}

export function setLang(next: Lang): void {
  saveLang(localStorage, next);
  show(next);
}

export function setFormats(answer: Formats): void {
  saved = answer;
  show(lang());
}

export async function loadFormats(): Promise<Formats | null> {
  try {
    const answer = await request<Formats>('GET', '/api/settings/formats');
    setFormats(answer);
    return answer;
  } catch {
    return null;
  }
}
