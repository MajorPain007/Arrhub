import { areas } from './providers.ts';

export type Kind = 'provider' | 'qualityprofile' | 'qualitydefinition' | 'customformat' | 'config' | 'records';

export type SettingsSection = { key: string; label: string; kind: Kind; only?: string };

export const sections: SettingsSection[] = [
  { key: 'qualityprofile', label: 'Profiles', kind: 'qualityprofile' },
  { key: 'qualitydefinition', label: 'Quality', kind: 'qualitydefinition' },
  { key: 'customformat', label: 'Custom Formats', kind: 'customformat' },
  { key: 'delayprofile', label: 'Delay Profiles', kind: 'records' },
  { key: 'releaseprofile', label: 'Release Profiles', kind: 'records', only: 'sonarr' },
  ...areas.map((a) => ({ key: a.key, label: a.label, kind: 'provider' as const })),
];

export const sectionsFor = (type: string): SettingsSection[] => sections.filter((s) => !s.only || s.only === type);
