import type { Call } from './activity.ts';
import type { Field } from './schema.ts';
import { has, t, type Key } from './i18n.ts';
import { apiBase, commandCall } from './system.ts';

export type Area = 'indexer' | 'downloadclient' | 'notification' | 'importlist' | 'metadata' | 'applications' | 'indexerproxy';

export const areas: Area[] = ['indexer', 'downloadclient', 'notification', 'importlist', 'metadata'];

export type Provider = { id?: number; name: string; implementation: string; implementationName: string; infoLink?: string; presets?: Provider[]; fields: Field[]; [key: string]: unknown };

export function areaBase(instance: string, type: string, area: Area): string {
  return `${apiBase(instance, type)}/${area}`;
}

export function saveCall(base: string, provider: Provider, force: boolean): Call {
  const path = provider.id ? `${base}/${provider.id}` : base;
  return { method: provider.id ? 'PUT' : 'POST', path: force ? `${path}?forceSave=true` : path };
}

export function testCall(base: string): Call {
  return { method: 'POST', path: `${base}/test` };
}

export function deleteCall(base: string, id: number): Call {
  return { method: 'DELETE', path: `${base}/${id}` };
}

function label(key: string): string {
  const words = key.replace(/([A-Z])/g, ' $1').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const needs: Record<string, string[]> = {
  onUpgrade: ['onDownload'],
  onEpisodeFileDeleteForUpgrade: ['onEpisodeFileDelete'],
  onMovieFileDeleteForUpgrade: ['onMovieFileDelete'],
  includeHealthWarnings: ['onHealthIssue', 'onHealthRestored'],
};

export function switches(provider: Provider): { key: string; label: string }[] {
  return Object.keys(provider)
    .filter((k) => typeof provider[k] === 'boolean' && !k.startsWith('supports') && !(k === 'enable' && 'syncLevel' in provider))
    .filter((k) => provider[`supports${k.charAt(0).toUpperCase()}${k.slice(1)}`] !== false)
    .filter((k) => !needs[k] || needs[k].some((n) => provider[n] === true))
    .map((k) => ({ key: k, label: has(`prov.switch.${k}`) ? t(`prov.switch.${k}` as Key) : label(k) }));
}

const healthEvents = ['onHealthIssue', 'onHealthRestored'];

function defaultsOf(area: Area, p: Provider): Record<string, unknown> {
  if (area === 'indexer') return { enableRss: p.supportsRss, enableAutomaticSearch: p.supportsSearch, enableInteractiveSearch: p.supportsSearch };
  if (area === 'downloadclient') return { enable: true };
  if (area === 'notification') return Object.fromEntries(Object.keys(p).filter((k) => /^on[A-Z]/.test(k) && !healthEvents.includes(k)).map((k) => [k, p[`supportsO${k.slice(1)}`]]));
  if (area === 'importlist') return 'enableAuto' in p ? { minimumAvailability: 'released' } : { enableAutomaticAdd: true, shouldMonitor: 'all', seriesType: 'standard', seasonFolder: true };
  return {};
}

export const newProvider = (area: Area, schema: Provider): Provider => ({ ...schema, ...defaultsOf(area, schema), name: schema.name || schema.implementationName });

export function copyOf(p: Provider): Provider {
  const { id, ...rest } = p;
  return { ...rest, name: `${p.name} - Copy`, fields: p.fields.map((f) => (f.privacy === 'password' || f.privacy === 'apiKey' ? { ...f, value: '' } : f)) } as Provider;
}

export const cloneable = (area: Area, type: string): boolean => area === 'indexer' || (area === 'importlist' && type === 'radarr');

export function helpOf(area: Area, key: string, appName: string): string {
  const name = `prov.help.${area}.${key}`;
  return has(name) ? t(name, { appName }) : '';
}

export function warnOf(area: Area, p: Provider, key: string): string {
  if (key === 'tags' && area === 'applications') return t('prov.warn.appTags');
  if (key === 'tags' && area === 'indexer' && 'appProfileId' in p) return t('prov.warn.indexerTags');
  if (area !== 'indexer') return '';
  if (/^enable(Rss)?$/.test(key) && p.supportsRss === false) return t('prov.warn.rss');
  return /Search$/.test(key) && p.supportsSearch === false ? t('prov.warn.search') : '';
}

export function isDisabled(provider: Provider): boolean {
  const flags = Object.keys(provider).filter((k) => typeof provider[k] === 'boolean' && (k === 'enable' || /^enable[A-Z]/.test(k)));
  return flags.length > 0 && flags.every((k) => provider[k] === false);
}

export function triggersOf(provider: Provider): string[] {
  return switches(provider).filter((s) => s.key.startsWith('on') && provider[s.key] === true).map((s) => s.label);
}

export function hasTags(provider: Provider): boolean {
  return Array.isArray(provider.tags);
}

export const toolAreas: Area[] = ['indexer', 'downloadclient', 'importlist', 'applications'];

export const optionAreas: Area[] = ['indexer', 'downloadclient', 'importlist'];

export const syncAppsCall = (api: string): Call => commandCall(api, 'ApplicationIndexerSync');

export const syncLevels = (): { value: string; name: string }[] => ['disabled', 'addOnly', 'fullSync'].map((value) => ({ value, name: t(`prov.sync.${value}` as Key) }));

export function testAllCall(base: string): Call {
  return { method: 'POST', path: `${base}/testall` };
}

export type TestResult = { id: number; ok: boolean; messages: string[] };

export function testAllResults(answer: unknown): TestResult[] {
  if (!Array.isArray(answer)) return [];
  return answer.map((r: { id: number; isValid: boolean; validationFailures?: { errorMessage: string }[] }) => ({
    id: r.id,
    ok: r.isValid === true,
    messages: (r.validationFailures ?? []).map((f) => f.errorMessage),
  }));
}

export type BulkChange = Record<string, unknown>;

export type TagMode = 'add' | 'remove' | 'replace';

export const tagModes = (): { value: TagMode; name: string }[] => (['add', 'remove', 'replace'] as const).map((value) => ({ value, name: t(`prov.tags.${value}`) }));

export function bulkEditCall(base: string, ids: number[], change: BulkChange, tags?: { ids: number[]; mode: TagMode }): Call {
  return { method: 'PUT', path: `${base}/bulk`, body: { ids, ...change, ...(tags ? { tags: tags.ids, applyTags: tags.mode } : {}) } };
}

export function bulkDeleteCall(base: string, ids: number[]): Call {
  return { method: 'DELETE', path: `${base}/bulk`, body: { ids } };
}

const capabilities = ['enableRss', 'enableAutomaticSearch', 'enableInteractiveSearch'] as const;

export function capabilitiesOf(provider: Provider): string[] {
  return capabilities.filter((k) => provider[k] === true && provider[`supports${k.slice(6)}`] !== false).map((k) => t(`prov.can.${k}`));
}

export type ManageField = { key: string; label: string };

const manageFlags: Record<string, string[]> = {
  indexer: ['enableRss', 'enableAutomaticSearch', 'enableInteractiveSearch'],
  downloadclient: ['enable', 'removeCompletedDownloads', 'removeFailedDownloads'],
  importlist: ['enableAutomaticAdd'],
  importlistradarr: ['enabled', 'enableAuto'],
  indexerprowlarr: ['enable'],
};

export function manageFlagsOf(area: Area, type: string): ManageField[] {
  const keys = manageFlags[area === 'importlist' && type === 'radarr' ? 'importlistradarr' : area === 'indexer' && type === 'prowlarr' ? 'indexerprowlarr' : area] ?? [];
  return keys.map((key) => ({ key, label: t(`prov.flag.${key}` as Key) }));
}

export function priorityOf(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 50 ? n : null;
}

export function manageChange(flags: Record<string, string>, priority: unknown, profile: unknown): BulkChange {
  const change: BulkChange = {};
  for (const [k, v] of Object.entries(flags)) if (v) change[k] = v === 'yes';
  const p = priorityOf(priority);
  if (p !== null) change.priority = p;
  if (profile !== '' && profile !== null && profile !== undefined) change.appProfileId = Number(profile);
  return change;
}
