import type { Call } from './activity.ts';
import type { Field } from './schema.ts';

export type Area = 'indexer' | 'downloadclient' | 'notification' | 'importlist' | 'metadata';

export const areas: { key: Area; label: string }[] = [
  { key: 'indexer', label: 'Indexers' },
  { key: 'downloadclient', label: 'Download Clients' },
  { key: 'notification', label: 'Connect' },
  { key: 'importlist', label: 'Import Lists' },
  { key: 'metadata', label: 'Metadata' },
];

export type Provider = { id?: number; name: string; implementation: string; implementationName: string; infoLink?: string; fields: Field[]; [key: string]: unknown };

export function areaBase(instance: string, area: Area): string {
  return `/api/i/${instance}/api/v3/${area}`;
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

export function switches(provider: Provider): { key: string; label: string }[] {
  return Object.keys(provider)
    .filter((k) => typeof provider[k] === 'boolean' && !k.startsWith('supports'))
    .filter((k) => provider[`supports${k.charAt(0).toUpperCase()}${k.slice(1)}`] !== false)
    .map((k) => ({ key: k, label: label(k) }));
}

export function isDisabled(provider: Provider): boolean {
  const flags = Object.keys(provider).filter((k) => typeof provider[k] === 'boolean' && (k === 'enable' || /^enable[A-Z]/.test(k)));
  return flags.length > 0 && flags.every((k) => provider[k] === false);
}

export function hasTags(provider: Provider): boolean {
  return Array.isArray(provider.tags);
}

export const toolAreas: Area[] = ['indexer', 'downloadclient', 'importlist'];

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

export const tagModes: { value: TagMode; name: string }[] = [
  { value: 'add', name: 'Add' },
  { value: 'remove', name: 'Remove' },
  { value: 'replace', name: 'Replace' },
];

export function bulkEditCall(base: string, ids: number[], change: BulkChange, tags?: { ids: number[]; mode: TagMode }): Call {
  return { method: 'PUT', path: `${base}/bulk`, body: { ids, ...change, ...(tags ? { tags: tags.ids, applyTags: tags.mode } : {}) } };
}

export function bulkDeleteCall(base: string, ids: number[]): Call {
  return { method: 'DELETE', path: `${base}/bulk`, body: { ids } };
}

const capabilities: [string, string][] = [
  ['enableRss', 'RSS'],
  ['enableAutomaticSearch', 'Automatic Search'],
  ['enableInteractiveSearch', 'Interactive Search'],
];

export function capabilitiesOf(provider: Provider): string[] {
  return capabilities.filter(([k]) => provider[k] === true && provider[`supports${k.slice(6)}`] !== false).map(([, name]) => name);
}

export type ManageField = { key: string; label: string };

const manageFlags: Record<string, ManageField[]> = {
  indexer: [
    { key: 'enableRss', label: 'Enable RSS' },
    { key: 'enableAutomaticSearch', label: 'Enable Automatic Search' },
    { key: 'enableInteractiveSearch', label: 'Enable Interactive Search' },
  ],
  downloadclient: [
    { key: 'enable', label: 'Enable' },
    { key: 'removeCompletedDownloads', label: 'Remove Completed' },
    { key: 'removeFailedDownloads', label: 'Remove Failed' },
  ],
};

export function manageFlagsOf(area: Area, type: string): ManageField[] {
  if (area === 'importlist') return type === 'radarr' ? [{ key: 'enabled', label: 'Enable' }, { key: 'enableAuto', label: 'Enable Automatic Add' }] : [{ key: 'enableAutomaticAdd', label: 'Enable Automatic Add' }];
  return manageFlags[area] ?? [];
}

export function priorityOf(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 50 ? n : null;
}
