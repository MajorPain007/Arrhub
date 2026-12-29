import { appKeys } from '../lang/apps.ts';
import { request } from './api.ts';
import { appLanguage, appTexts, commonLang, isArr, setAppLanguage, uiConfig, type LanguageFailure } from './applang.ts';
import { useFormats } from './format.ts';
import { lang, langOf, saveLang, useLang, type AppTexts, type Lang } from './i18n.ts';
import type { Instance } from './instances.ts';

const TEXTS = 'arrhub.texts';
const PICKED = 'arrhub.lang.picked';

type Kept = { lang: Lang; build: string; day: string; texts: AppTexts };

const build = import.meta.url;
const today = () => new Date().toDateString();

function kept(): Kept | null {
  try {
    return JSON.parse(localStorage.getItem(TEXTS) ?? 'null') as Kept | null;
  } catch {
    return null;
  }
}

function keep(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
}

function show(next: Lang): void {
  const texts = kept();
  useLang(next, texts?.lang === next ? texts.texts : {});
  document.documentElement.lang = next;
}

export function startLang(): void {
  show(langOf(localStorage, navigator.languages));
}

export function pickLang(next: Lang): void {
  saveLang(localStorage, next);
  keep(PICKED, '1');
  show(next);
}

export function useSavedLang(saved: Lang | undefined): void {
  if (!saved || localStorage.getItem(PICKED)) return;
  saveLang(localStorage, saved);
  show(saved);
}

async function loadTexts(arrs: Instance[], types: string[], next: Lang): Promise<void> {
  const old = kept();
  if (old?.lang === next && old.build === build && old.day === today()) return;
  const firsts = [...new Set(arrs.map((i) => i.type))].map((type) => arrs.find((i) => i.type === type)!);
  const answers = await Promise.allSettled(firsts.map(appTexts));
  const wanted = new Set(Object.values(appKeys).flatMap((k) => k.split('|')));
  const texts: AppTexts = old?.lang === next ? old.texts : {};
  answers.forEach((a, n) => {
    if (a.status === 'fulfilled') texts[firsts[n].type] = Object.fromEntries(Object.entries(a.value).filter(([k]) => wanted.has(k)));
  });
  keep(TEXTS, JSON.stringify({ lang: next, build, day: types.every((type) => texts[type]) ? today() : '', texts } satisfies Kept));
}

async function applyLang(instances: Instance[], next: Lang): Promise<LanguageFailure[]> {
  const failed = await setAppLanguage(instances, next);
  const arrs = instances.filter(isArr);
  await loadTexts(arrs.filter((i) => !failed.some((f) => f.instance === i)), arrs.map((i) => i.type), next);
  saveLang(localStorage, next);
  show(next);
  return failed;
}

export async function chooseLang(instances: Instance[], next: Lang): Promise<LanguageFailure[]> {
  await request('PUT', '/api/language', { language: next });
  localStorage.removeItem(PICKED);
  return applyLang(instances, next);
}

export async function followLang(instances: Instance[], saved: Lang | undefined): Promise<void> {
  if (saved && !localStorage.getItem(PICKED)) {
    await applyLang(instances, lang());
    return;
  }
  if (localStorage.getItem(PICKED)) {
    await chooseLang(instances, lang());
    return;
  }
  const answers = await Promise.allSettled(instances.filter(isArr).map(appLanguage));
  await chooseLang(instances, commonLang(answers.flatMap((a) => (a.status === 'fulfilled' ? [a.value] : []))) ?? lang());
}

export async function prepareLang(saved: Lang | undefined): Promise<void> {
  const texts = kept();
  if (saved && texts?.lang === lang() && texts.build === build) return;
  await followLang(await request<Instance[]>('GET', '/api/instances'), saved);
}

export async function followFormats(instance: Instance | undefined, instances: Instance[]): Promise<void> {
  const from = instance && isArr(instance) ? instance : instances.find(isArr);
  if (!from) return;
  try {
    useFormats(await uiConfig(from));
  } catch {
    return;
  }
}
