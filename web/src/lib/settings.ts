import { areas } from './providers.ts';

export type Kind = 'sab' | 'provider' | 'qualityprofile' | 'qualitydefinition' | 'customformat' | 'config' | 'records' | 'system' | 'tasks' | 'logs' | 'backups' | 'updates' | 'info';

export type SettingsSection = { key: string; label: string; kind: Kind; only?: string };

export const sections: SettingsSection[] = [
  { key: 'mediamanagement', label: 'Media Management', kind: 'config' },
  { key: 'naming', label: 'Naming', kind: 'config' },
  { key: 'rootfolder', label: 'Root Folders', kind: 'records' },
  { key: 'qualityprofile', label: 'Profiles', kind: 'qualityprofile' },
  { key: 'qualitydefinition', label: 'Quality', kind: 'qualitydefinition' },
  { key: 'customformat', label: 'Custom Formats', kind: 'customformat' },
  { key: 'delayprofile', label: 'Delay Profiles', kind: 'records' },
  { key: 'releaseprofile', label: 'Release Profiles', kind: 'records' },
  ...areas.map((a) => ({ key: a.key, label: a.label, kind: 'provider' as const })),
  { key: 'remotepathmapping', label: 'Remote Paths', kind: 'records' },
  { key: 'exclusions', label: 'Exclusions', kind: 'records' },
  { key: 'metadatasource', label: 'Metadata Source', kind: 'info', only: 'sonarr' },
  { key: 'tag', label: 'Tags', kind: 'records' },
  { key: 'host', label: 'General', kind: 'config' },
  { key: 'ui', label: 'UI', kind: 'config' },
];

export const systemSections: SettingsSection[] = [
  { key: 'status', label: 'Status', kind: 'system' },
  { key: 'tasks', label: 'Tasks', kind: 'tasks' },
  { key: 'backup', label: 'Backup', kind: 'backups' },
  { key: 'updates', label: 'Updates', kind: 'updates' },
  { key: 'logs', label: 'Logs', kind: 'logs' },
];

export const sectionsFor = (type: string): SettingsSection[] => sections.filter((s) => !s.only || s.only === type);

export const sabSections: SettingsSection[] = [
  { key: 'general', label: 'General', kind: 'sab' },
  { key: 'folders', label: 'Folders', kind: 'sab' },
  { key: 'servers', label: 'Servers', kind: 'sab' },
  { key: 'categories', label: 'Categories', kind: 'sab' },
  { key: 'switches', label: 'Switches', kind: 'sab' },
  { key: 'sorting', label: 'Sorting', kind: 'sab' },
  { key: 'notifications', label: 'Notifications', kind: 'sab' },
  { key: 'scheduling', label: 'Scheduling', kind: 'sab' },
  { key: 'rss', label: 'RSS', kind: 'sab' },
  { key: 'special', label: 'Special', kind: 'sab' },
];

export const sabSystem: SettingsSection[] = [
  { key: 'status', label: 'Status', kind: 'sab' },
  { key: 'logs', label: 'Logs', kind: 'sab' },
];
