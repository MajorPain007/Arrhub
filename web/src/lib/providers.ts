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

export type Call = { method: string; path: string };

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
