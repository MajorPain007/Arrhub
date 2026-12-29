import { sabCall } from './activity.ts';
import { messageOf, request } from './api.ts';
import type { Option } from './config.ts';
import type { Instance } from './instances.ts';
import type { Lang } from './i18n.ts';
import { sectionCall } from './sab.ts';
import { apiBase } from './system.ts';
import type { Formats } from './format.ts';

const names: Record<Lang, string> = { en: 'English', de: 'German' };

export const appLanguages = Object.keys(names) as Lang[];

export type UiConfig = Formats & { id: number; uiLanguage: number | string };
type AppLanguage = { id: number; name: string };

const plain = (name: string) => name.replace(/\s/g, '').toLowerCase();

export const isArr = (i: Instance): boolean => i.type !== 'sabnzbd';

export function languageId(list: AppLanguage[], lang: Lang): number | undefined {
  return list.find((l) => plain(l.name) === plain(names[lang]))?.id;
}

export function languageOf(config: UiConfig, list: AppLanguage[]): Lang | undefined {
  return appLanguages.find((l) => config.uiLanguage === (typeof config.uiLanguage === 'string' ? l : languageId(list, l)));
}

export const commonLang = (langs: (Lang | undefined)[]): Lang | undefined => (langs.every((l) => l === langs[0]) ? langs[0] : undefined);

const listOf = (i: Instance) => (i.type === 'prowlarr' ? Promise.resolve([]) : request<AppLanguage[]>('GET', `${apiBase(i.id, i.type)}/language`));

export const uiConfig = (i: Instance): Promise<UiConfig> => request<UiConfig>('GET', `${apiBase(i.id, i.type)}/config/ui`);

export async function appLanguage(i: Instance): Promise<Lang | undefined> {
  const [config, list] = await Promise.all([uiConfig(i), listOf(i)]);
  return languageOf(config, list);
}

export async function appTexts(i: Instance): Promise<Record<string, string>> {
  const answer = await request<{ strings?: Record<string, string>; Strings?: Record<string, string> } & Record<string, string>>('GET', `${apiBase(i.id, i.type)}/localization`);
  return answer.strings ?? answer.Strings ?? answer;
}

async function setOne(i: Instance, lang: Lang): Promise<void> {
  if (i.type === 'sabnzbd') {
    const now = sectionCall(i.id, 'misc');
    const saved = await request<{ config: { misc: { language: string } } }>(now.method, now.path);
    if (saved.config.misc.language === lang) return;
    const c = sabCall(i.id, [['mode', 'set_config'], ['section', 'misc'], ['keyword', 'language'], ['value', lang]]);
    await request(c.method, c.path, c.body);
    return;
  }
  const [config, list] = await Promise.all([uiConfig(i), listOf(i)]);
  const uiLanguage = i.type === 'prowlarr' ? lang : languageId(list, lang);
  if (uiLanguage === undefined || uiLanguage === config.uiLanguage) return;
  await request('PUT', `${apiBase(i.id, i.type)}/config/ui/${config.id}`, { ...config, uiLanguage });
}

export type LanguageFailure = { instance: Instance; error: string };

export async function setAppLanguage(instances: Instance[], lang: Lang): Promise<LanguageFailure[]> {
  const results = await Promise.allSettled(instances.map((i) => setOne(i, lang)));
  return results.flatMap((r, n) => (r.status === 'rejected' ? [{ instance: instances[n], error: messageOf(r.reason) }] : []));
}

export const languageOptions = async (i: Instance): Promise<Option[]> => (await listOf(i)).filter((l) => l.id > 0).map((l) => ({ value: l.id, name: l.name }));
