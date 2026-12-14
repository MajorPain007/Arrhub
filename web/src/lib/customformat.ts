import { t } from './i18n.ts';
import type { Field } from './schema.ts';

export type Spec = { name: string; implementation: string; implementationName?: string; infoLink?: string; negate: boolean; required: boolean; fields: Field[] };
export type CustomFormat = { id?: number; name: string; includeCustomFormatWhenRenaming: boolean; specifications: Spec[] };

export function exportFormat(cf: CustomFormat): string {
  const specifications = cf.specifications.map((s) => ({
    name: s.name,
    implementation: s.implementation,
    negate: s.negate,
    required: s.required,
    fields: Object.fromEntries(s.fields.map((f) => [f.name, f.value])),
  }));
  return JSON.stringify({ name: cf.name, includeCustomFormatWhenRenaming: cf.includeCustomFormatWhenRenaming, specifications }, null, 2);
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function importFormat(text: string, schema: Spec[]): CustomFormat {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(t('cf.notJson'));
  }
  if (!isObject(data)) throw new Error(t('cf.notObject'));
  if (typeof data.name !== 'string' || data.name === '') throw new Error(t('cf.noName'));
  if (!Array.isArray(data.specifications)) throw new Error(t('cf.notList'));
  const specifications = data.specifications.map((raw: unknown) => {
    const s = isObject(raw) ? raw : {};
    const base = schema.find((x) => x.implementation === s.implementation);
    if (!base) throw new Error(t('cf.unknownType', { type: String(s.implementation) }));
    const given = new Map(Array.isArray(s.fields) ? s.fields.filter(isObject).map((f) => [f.name, f.value]) : Object.entries(isObject(s.fields) ? s.fields : {}));
    return {
      name: String(s.name ?? base.implementationName ?? base.implementation),
      implementation: base.implementation,
      implementationName: base.implementationName,
      infoLink: base.infoLink,
      negate: s.negate === true,
      required: s.required === true,
      fields: base.fields.map((f) => (given.has(f.name) ? { ...f, value: given.get(f.name) } : { ...f })),
    };
  });
  return { name: data.name, includeCustomFormatWhenRenaming: data.includeCustomFormatWhenRenaming === true, specifications };
}
