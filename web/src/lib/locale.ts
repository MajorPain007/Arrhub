import { appKeys } from '../lang/apps.ts';
import { request } from './api.ts';
import { appLanguage, commonLang, isArr, setAppLanguage, uiConfig } from './applang.ts';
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

const fetchTexts = () => request<AppTexts>('GET', '/api/language/texts');

function wantedTexts(all: AppTexts): AppTexts {
  const wanted = new Set(Object.values(appKeys).flatMap((k) => k.split('|')));
  return Object.fromEntries(Object.entries(all).map(([type, words]) => [type, Object.fromEntries(Object.entries(words).filter(([k]) => wanted.has(k)))]));
}

export async function readLang(saved: Lang | undefined): Promise<void> {
  if (!saved) return;
  keep(TEXTS, JSON.stringify({ lang: saved, build, day: today(), texts: wantedTexts(await fetchTexts()) } satisfies Kept));
  saveLang(localStorage, saved);
  show(saved);
}

async function loadTexts(instances: Instance[], next: Lang): Promise<void> {
  let all = await fetchTexts();
  const missing = instances.filter((i) => isArr(i) && !all[i.type]);
  if (next !== 'en' && missing.length) {
    await setAppLanguage(missing, next);
    all = await fetchTexts();
  }
  const texts = wantedTexts(all);
  const complete = next === 'en' || instances.every((i) => !isArr(i) || all[i.type]);
  keep(TEXTS, JSON.stringify({ lang: next, build, day: complete ? today() : '', texts } satisfies Kept));
}

async function useNewLang(instances: Instance[], next: Lang): Promise<void> {
  await loadTexts(instances, next);
  saveLang(localStorage, next);
  show(next);
}

const store = (next: Lang) => request('PUT', '/api/language', { language: next });

export async function chooseLang(instances: Instance[], next: Lang): Promise<string[]> {
  await store(next);
  localStorage.removeItem(PICKED);
  const failed = await setAppLanguage(instances, next);
  await useNewLang(instances, next);
  return failed;
}

export async function followLang(instances: Instance[], saved: Lang | undefined): Promise<void> {
  if (localStorage.getItem(PICKED)) {
    await chooseLang(instances, lang());
    return;
  }
  const texts = kept();
  const types = instances.filter(isArr).map((i) => i.type);
  if (saved && texts?.lang === lang() && texts.build === build && texts.day === today() && (lang() === 'en' || types.every((type) => texts.texts[type]))) return;
  if (saved) {
    await useNewLang(instances, lang());
    return;
  }
  const answers = await Promise.allSettled(instances.filter(isArr).map(appLanguage));
  const next = commonLang(answers.flatMap((a) => (a.status === 'fulfilled' ? [a.value] : []))) ?? lang();
  await store(next);
  await useNewLang(instances, next);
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
