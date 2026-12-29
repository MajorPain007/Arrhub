import { appKeys } from '../lang/apps.ts';
import { appLanguage, appTexts, commonLang, isArr, setAppLanguage, uiConfig } from './applang.ts';
import { useFormats } from './format.ts';
import { lang, langOf, saveLang, useLang, type AppTexts, type Lang } from './i18n.ts';
import type { Instance } from './instances.ts';

const TEXTS = 'arrhub.texts';
const PICKED = 'arrhub.lang.picked';

type Kept = { lang: Lang; day: string; texts: AppTexts };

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

async function loadTexts(arrs: Instance[], types: string[], next: Lang): Promise<void> {
  const old = kept();
  if (old?.lang === next && old.day === today()) return;
  const firsts = [...new Set(arrs.map((i) => i.type))].map((type) => arrs.find((i) => i.type === type)!);
  const answers = await Promise.allSettled(firsts.map(appTexts));
  const wanted = new Set(Object.values(appKeys).flatMap((k) => k.split('|')));
  const texts: AppTexts = old?.lang === next ? old.texts : {};
  answers.forEach((a, n) => {
    if (a.status === 'fulfilled') texts[firsts[n].type] = Object.fromEntries(Object.entries(a.value).filter(([k]) => wanted.has(k)));
  });
  keep(TEXTS, JSON.stringify({ lang: next, day: types.every((type) => texts[type]) ? today() : '', texts } satisfies Kept));
}

export async function followApps(instances: Instance[]): Promise<string[]> {
  const failed = localStorage.getItem(PICKED) ? await setAppLanguage(instances, lang()) : [];
  if (instances.length && !failed.length) localStorage.removeItem(PICKED);
  const arrs = instances.filter(isArr);
  const langs = await Promise.all(arrs.map((i) => appLanguage(i).catch(() => null)));
  const reached = langs.filter((l) => l !== null);
  if (reached.length) {
    const next = commonLang(reached);
    await loadTexts(arrs.filter((_, n) => langs[n] === next), arrs.map((i) => i.type), next);
    saveLang(localStorage, next);
    show(next);
  }
  return failed;
}

export async function chooseLang(instances: Instance[], next: Lang): Promise<string[]> {
  pickLang(next);
  return followApps(instances);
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
