import { appKeys } from '../lang/apps.ts';
import { appLanguage, appTexts, isArr, setAppLanguage, uiConfig } from './applang.ts';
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
  document.documentElement.lang = next.replace('_', '-');
}

export function startLang(): void {
  show(langOf(localStorage, navigator.languages));
}

export function pickLang(next: Lang): void {
  saveLang(localStorage, next);
  keep(PICKED, '1');
  show(next);
}

async function loadTexts(instances: Instance[], next: Lang): Promise<void> {
  const old = kept();
  if (old?.lang === next && old.day === today()) return;
  const firsts = ['sonarr', 'radarr', 'prowlarr'].flatMap((type) => instances.find((i) => i.type === type) ?? []);
  const answers = await Promise.allSettled(firsts.map(async (i) => ((await appLanguage(i)) === next ? appTexts(i) : {})));
  const wanted = new Set(Object.values(appKeys).flatMap((k) => k.split('|')));
  const used = (all: Record<string, string>) => Object.fromEntries(Object.entries(all).filter(([k]) => wanted.has(k)));
  const texts = Object.fromEntries(answers.map((a, n) => [firsts[n].type, a.status === 'fulfilled' ? used(a.value) : {}]));
  if (Object.values(texts).some((x) => Object.keys(x).length)) keep(TEXTS, JSON.stringify({ lang: next, day: today(), texts } satisfies Kept));
}

export async function followApps(instances: Instance[]): Promise<string[]> {
  const failed = localStorage.getItem(PICKED) ? await setAppLanguage(instances, lang()) : [];
  if (instances.length && !failed.length) localStorage.removeItem(PICKED);
  for (const i of instances.filter(isArr)) {
    try {
      const next = await appLanguage(i);
      await loadTexts(instances, next);
      saveLang(localStorage, next);
      show(next);
      break;
    } catch {
      continue;
    }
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
