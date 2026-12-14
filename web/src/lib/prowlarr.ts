import { dateTimeText } from './format.ts';
import { has, lang, t, type Key } from './i18n.ts';
import type { Provider } from './providers.ts';

export type IndexerStatus = { indexerId: number; disabledTill?: string };

export type IndexerLists = { statuses: IndexerStatus[]; profiles: { id: number; name: string }[]; tags: { id: number; label: string }[] };

export type IndexerFacts = { state: { label: string; tone: 'ok' | 'err' | 'dim' }; protocol: string; priority: number | null; profile: string; tags: string[] };

export function protocolText(p: string): string {
  const key = `prowlarr.protocol.${p}`;
  return has(key) ? t(key) : p;
}

export function indexerFacts(p: Provider, lists: IndexerLists, now = Date.now()): IndexerFacts {
  const till = Date.parse(lists.statuses.find((s) => s.indexerId === p.id)?.disabledTill ?? '');
  const state = p.enable !== true ? { label: t('arr.disabled'), tone: 'dim' as const } : till > now ? { label: t('prowlarr.disabledTill', { time: dateTimeText(new Date(till)) }), tone: 'err' as const } : { label: t('arr.enabled'), tone: 'ok' as const };
  const profile = lists.profiles.find((x) => x.id === p.appProfileId);
  return {
    state,
    protocol: protocolText(String(p.protocol ?? '')),
    priority: typeof p.priority === 'number' ? p.priority : null,
    profile: profile?.name ?? String(p.appProfileId ?? ''),
    tags: ((p.tags as number[] | undefined) ?? []).map((id) => lists.tags.find((x) => x.id === id)?.label ?? String(id)),
  };
}

export type DefinitionFilter = { term: string; protocol: string; language: string; privacy: string };

export function pickDefinitions(list: Provider[], f: DefinitionFilter): Provider[] {
  const term = f.term.trim().toLowerCase();
  return list.filter((d) => String(d.name ?? '').toLowerCase().includes(term) && (!f.protocol || d.protocol === f.protocol) && (!f.language || d.language === f.language) && (!f.privacy || d.privacy === f.privacy));
}

export const languagesOf = (list: Provider[]): string[] => [...new Set(list.map((d) => String(d.language ?? '')).filter(Boolean))].sort();

export const privacies = ['public', 'semiPrivate', 'private'];

export const privacyText = (p: string): string => (privacies.includes(p) ? t(`prowlarr.privacy.${p}` as Key) : p);

export function newIndexer(definition: Provider, profiles: IndexerLists['profiles']): Provider {
  return { ...definition, enable: true, appProfileId: definition.appProfileId || profiles[0]?.id || 0 };
}

export const protocols = ['usenet', 'torrent'];

export function languageText(code: string): string {
  try {
    return new Intl.DisplayNames([lang()], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}
