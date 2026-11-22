import { areas } from './providers.ts';

export type Kind = 'provider' | 'qualityprofile' | 'qualitydefinition' | 'customformat' | 'config' | 'records' | 'system' | 'tasks' | 'logs' | 'backups' | 'updates' | 'blocklist';

export type SettingsSection = { key: string; label: string; kind: Kind; only?: string };

export const sections: SettingsSection[] = [
  { key: 'mediamanagement', label: 'Media Management', kind: 'config' },
  { key: 'naming', label: 'Naming', kind: 'config' },
  { key: 'rootfolder', label: 'Root Folders', kind: 'records' },
  { key: 'qualityprofile', label: 'Profiles', kind: 'qualityprofile' },
  { key: 'qualitydefinition', label: 'Quality', kind: 'qualitydefinition' },
  { key: 'customformat', label: 'Custom Formats', kind: 'customformat' },
  { key: 'delayprofile', label: 'Delay Profiles', kind: 'records' },
  { key: 'releaseprofile', label: 'Release Profiles', kind: 'records', only: 'sonarr' },
  ...areas.map((a) => ({ key: a.key, label: a.label, kind: 'provider' as const })),
  { key: 'remotepathmapping', label: 'Remote Paths', kind: 'records' },
  { key: 'exclusions', label: 'Exclusions', kind: 'records' },
  { key: 'tag', label: 'Tags', kind: 'records' },
  { key: 'host', label: 'General', kind: 'config' },
  { key: 'ui', label: 'UI', kind: 'config' },
  { key: 'system', label: 'System', kind: 'system' },
  { key: 'tasks', label: 'Tasks', kind: 'tasks' },
  { key: 'logs', label: 'Logs', kind: 'logs' },
  { key: 'backup', label: 'Backups', kind: 'backups' },
  { key: 'updates', label: 'Updates', kind: 'updates' },
  { key: 'blocklist', label: 'Blocklist', kind: 'blocklist' },
];

export const sectionsFor = (type: string): SettingsSection[] => sections.filter((s) => !s.only || s.only === type);
