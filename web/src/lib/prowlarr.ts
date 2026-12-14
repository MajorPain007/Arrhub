import { dateTimeText } from './format.ts';
import { has, t } from './i18n.ts';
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
