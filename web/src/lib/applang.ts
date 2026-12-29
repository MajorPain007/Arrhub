import { sabCall } from './activity.ts';
import { messageOf, request } from './api.ts';
import type { Option } from './config.ts';
import type { Instance } from './instances.ts';
import type { Lang } from './i18n.ts';
import { sabLanguages, sectionCall } from './sab.ts';
import { apiBase } from './system.ts';
import type { Formats } from './format.ts';

const names: Record<string, string> = {
  en: 'English',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
  es_MX: 'Spanish (Latino)',
  it: 'Italian',
  nl: 'Dutch',
  pt: 'Portuguese',
  pt_BR: 'Portuguese (Brazil)',
  pl: 'Polish',
  cs: 'Czech',
  sk: 'Slovak',
  hu: 'Hungarian',
  ro: 'Romanian',
  bg: 'Bulgarian',
  hr: 'Croatian',
  sr: 'Serbian',
  bs: 'Bosnian',
  el: 'Greek',
  tr: 'Turkish',
  ru: 'Russian',
  uk: 'Ukrainian',
  lt: 'Lithuanian',
  et: 'Estonian',
  fi: 'Finnish',
  sv: 'Swedish',
  da: 'Danish',
  nb_NO: 'Norwegian',
  is: 'Icelandic',
  ca: 'Catalan',
  ar: 'Arabic',
  he: 'Hebrew',
  fa: 'Persian',
  hi: 'Hindi',
  ta: 'Tamil',
  th: 'Thai',
  vi: 'Vietnamese',
  id: 'Indonesian',
  ja: 'Japanese',
  ko: 'Korean',
  zh_CN: 'Chinese',
};

export const appLanguages: Lang[] = Object.keys(names);

export type UiConfig = Formats & { id: number; uiLanguage: number | string };
type AppLanguage = { id: number; name: string };

const plain = (name: string) => name.replace(/\s/g, '').toLowerCase();

export const isArr = (i: Instance): boolean => i.type !== 'sabnzbd';

export function languageId(list: AppLanguage[], lang: Lang): number | undefined {
  return list.find((l) => plain(l.name) === plain(names[lang] ?? ''))?.id;
}

export function languageOf(config: UiConfig, list: AppLanguage[]): Lang {
  if (typeof config.uiLanguage === 'string') return config.uiLanguage;
  const name = list.find((l) => l.id === config.uiLanguage)?.name ?? '';
  return appLanguages.find((l) => plain(names[l]) === plain(name)) ?? 'en';
}

const listOf = (i: Instance) => (i.type === 'prowlarr' ? Promise.resolve([]) : request<AppLanguage[]>('GET', `${apiBase(i.id, i.type)}/language`));

export const uiConfig = (i: Instance): Promise<UiConfig> => request<UiConfig>('GET', `${apiBase(i.id, i.type)}/config/ui`);

export async function appLanguage(i: Instance): Promise<Lang> {
  const [config, list] = await Promise.all([uiConfig(i), listOf(i)]);
  return languageOf(config, list);
}

export async function appTexts(i: Instance): Promise<Record<string, string>> {
  const answer = await request<{ strings?: Record<string, string>; Strings?: Record<string, string> } & Record<string, string>>('GET', `${apiBase(i.id, i.type)}/localization`);
  return answer.strings ?? answer.Strings ?? answer;
}

async function setOne(i: Instance, lang: Lang): Promise<void> {
  if (i.type === 'sabnzbd') {
    const code = lang === 'nb_NO' ? 'nb' : lang;
    if (!sabLanguages.includes(code)) return;
    const now = sectionCall(i.id, 'misc');
    const saved = await request<{ config: { misc: { language: string } } }>(now.method, now.path);
    if (saved.config.misc.language === code) return;
    const c = sabCall(i.id, [['mode', 'set_config'], ['section', 'misc'], ['keyword', 'language'], ['value', code]]);
    await request(c.method, c.path, c.body);
    return;
  }
  const [config, list] = await Promise.all([uiConfig(i), listOf(i)]);
  const uiLanguage = i.type === 'prowlarr' ? lang : languageId(list, lang);
  if (uiLanguage === undefined || uiLanguage === config.uiLanguage) return;
  await request('PUT', `${apiBase(i.id, i.type)}/config/ui/${config.id}`, { ...config, uiLanguage });
}

export async function setAppLanguage(instances: Instance[], lang: Lang): Promise<string[]> {
  const results = await Promise.allSettled(instances.map((i) => setOne(i, lang)));
  return results.flatMap((r, n) => (r.status === 'rejected' ? [`${instances[n].name}: ${messageOf(r.reason)}`] : []));
}

export const languageOptions = async (i: Instance): Promise<Option[]> =>
  i.type === 'prowlarr' ? request<Option[]>('GET', `${apiBase(i.id, i.type)}/localization/options`) : (await listOf(i)).filter((l) => l.id > 0).map((l) => ({ value: l.id, name: l.name }));
