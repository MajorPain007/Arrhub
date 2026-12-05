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
    throw new Error('This is not valid JSON.');
  }
  if (!isObject(data)) throw new Error('The JSON must be an object with a name and specifications.');
  if (typeof data.name !== 'string' || data.name === '') throw new Error('The name is missing.');
  if (!Array.isArray(data.specifications)) throw new Error('The specifications must be a list.');
  const specifications = data.specifications.map((raw: unknown) => {
    const s = isObject(raw) ? raw : {};
    const base = schema.find((x) => x.implementation === s.implementation);
    if (!base) throw new Error(`Unknown specification type ${String(s.implementation)}.`);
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
