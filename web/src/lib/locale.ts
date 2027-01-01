import { explain, request, type Problem } from './api.ts';
import { lang, useLang, type Lang } from './i18n.ts';

const KEY = 'arrhub.lang';
const PICKED = 'arrhub.lang.picked';

export function langOf(storage: Pick<Storage, 'getItem'>, languages: readonly string[]): Lang {
  const kept = storage.getItem(KEY);
  if (kept === 'en' || kept === 'de') return kept;
  return /^de(-|$)/i.test(languages[0] ?? '') ? 'de' : 'en';
}

function show(next: Lang): void {
  localStorage.setItem(KEY, next);
  useLang(next);
  document.documentElement.lang = next;
}

export const startLang = (): void => show(langOf(localStorage, navigator.languages));

export function pickLang(next: Lang): void {
  localStorage.setItem(PICKED, '1');
  show(next);
}

export async function chooseLang(next: Lang): Promise<string[]> {
  const { failed } = await request<{ failed: (Problem & { name: string })[] }>('PUT', '/api/language', { language: next });
  localStorage.removeItem(PICKED);
  show(next);
  return failed.map((f) => `${f.name}: ${explain(f)}`);
}

export async function followLang(saved: Lang | undefined, signedIn: boolean): Promise<void> {
  if (!localStorage.getItem(PICKED)) {
    if (saved) show(saved);
  } else if (signedIn) await chooseLang(lang());
}
