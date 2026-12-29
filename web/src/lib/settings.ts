import { t, type Key } from './i18n.ts';
import { areas } from './providers.ts';

export type Kind = 'sab' | 'provider' | 'qualityprofile' | 'qualitydefinition' | 'customformat' | 'config' | 'records' | 'system' | 'tasks' | 'logs' | 'backups' | 'updates' | 'info';

export type SettingsSection = { key: string; kind: Kind; only?: string; name?: string };

export const sections: SettingsSection[] = [
  { key: 'mediamanagement', kind: 'config' },
  { key: 'naming', kind: 'config' },
  { key: 'rootfolder', kind: 'records' },
  { key: 'qualityprofile', kind: 'qualityprofile' },
  { key: 'qualitydefinition', kind: 'qualitydefinition' },
  { key: 'customformat', kind: 'customformat' },
  { key: 'delayprofile', kind: 'records' },
  { key: 'releaseprofile', kind: 'records' },
  ...areas.map((key) => ({ key, kind: 'provider' as const })),
  { key: 'remotepathmapping', kind: 'records' },
  { key: 'exclusions', kind: 'records' },
  { key: 'metadatasource', kind: 'info', only: 'sonarr' },
  { key: 'tag', kind: 'records' },
  { key: 'host', kind: 'config' },
  { key: 'ui', kind: 'config' },
];

export const systemSections: SettingsSection[] = [
  { key: 'status', kind: 'system' },
  { key: 'tasks', kind: 'tasks' },
  { key: 'backup', kind: 'backups' },
  { key: 'updates', kind: 'updates' },
  { key: 'logs', kind: 'logs', name: 'events' },
  { key: 'logfiles', kind: 'logs' },
];

export const sectionLabel = (s: SettingsSection): string => t(`section.${s.name ?? s.key}` as Key);

export const prowlarrSections: SettingsSection[] = [
  { key: 'indexerproxy', kind: 'provider' },
  { key: 'applications', kind: 'provider' },
  { key: 'appprofile', kind: 'records' },
  { key: 'downloadclient', kind: 'provider' },
  { key: 'notification', kind: 'provider', name: 'notifications' },
  { key: 'tag', kind: 'records' },
  { key: 'host', kind: 'config' },
  { key: 'ui', kind: 'config' },
];

const joined: Record<string, string[]> = {
  mediamanagement: ['naming', 'mediamanagement', 'rootfolder'],
  qualityprofile: ['qualityprofile', 'delayprofile', 'releaseprofile'],
  downloadclient: ['downloadclient', 'remotepathmapping'],
  importlist: ['importlist', 'exclusions'],
  applications: ['applications', 'appprofile'],
};

const arrOrder = ['mediamanagement', 'qualityprofile', 'qualitydefinition', 'customformat', 'indexer', 'downloadclient', 'importlist', 'notification', 'metadata', 'metadatasource', 'tag', 'host', 'ui'];
const prowlarrOrder = ['indexerproxy', 'applications', 'downloadclient', 'notification', 'tag', 'host', 'ui'];

function menuLabel(s: SettingsSection): string {
  if (s.key === 'indexerproxy') return t('section.indexer');
  if (s.key === 'applications') return t('menu.apps');
  if (s.name === 'notifications') return sectionLabel(s);
  if (s.key === 'notification') return t('section.connect');
  return s.key === 'qualitydefinition' ? t('section.quality') : sectionLabel(s);
}

export type SettingsPage = { key: string; label: string; parts: SettingsSection[] };

const single = (s: SettingsSection): SettingsPage => ({ key: s.key, label: sectionLabel(s), parts: [s] });

export function pagesOf(type: string, group: 'settings' | 'system'): SettingsPage[] {
  if (type === 'sabnzbd') return (group === 'system' ? sabSystem : sabSections).map(single);
  if (group === 'system') return systemSections.map(single);
  const list = sectionsFor(type);
  return (type === 'prowlarr' ? prowlarrOrder : arrOrder).flatMap((key) => {
    const first = list.find((s) => s.key === key);
    if (!first) return [];
    const parts = (joined[key] ?? [key]).flatMap((k) => list.filter((s) => s.key === k));
    return [{ key, label: menuLabel(first), parts }];
  });
}

export const sectionsFor = (type: string): SettingsSection[] => (type === 'prowlarr' ? prowlarrSections : sections.filter((s) => !s.only || s.only === type));

export const sabSections: SettingsSection[] = [
  { key: 'general', kind: 'sab' },
  { key: 'folders', kind: 'sab' },
  { key: 'servers', kind: 'sab' },
  { key: 'categories', kind: 'sab' },
  { key: 'switches', kind: 'sab' },
  { key: 'sorting', kind: 'sab' },
  { key: 'notifications', kind: 'sab' },
  { key: 'scheduling', kind: 'sab' },
  { key: 'rss', kind: 'sab' },
  { key: 'special', kind: 'sab' },
];

export const sabSystem: SettingsSection[] = [
  { key: 'status', kind: 'sab' },
  { key: 'logs', kind: 'sab' },
];
