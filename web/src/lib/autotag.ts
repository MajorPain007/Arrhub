import { t } from './i18n.ts';
import type { Field } from './schema.ts';

export type Spec = { implementation: string; implementationName: string; name: string; negate: boolean; required: boolean; fields: Field[] };

export type AutoTag = { id?: number; name: string; removeTagsAutomatically: boolean; tags: number[]; specifications: Spec[] };

export type Choices = { profiles: { id: number; name: string }[]; roots: { path: string }[]; tags: { id: number; label: string }[] };

export const autoTagBase = (id: string): string => `/api/i/${id}/api/v3/autotagging`;

export const blankAutoTag = (): AutoTag => ({ name: '', removeTagsAutomatically: false, tags: [], specifications: [] });

export const newCondition = (schema: Spec): Spec => ({ ...structuredClone(schema), name: schema.implementationName, negate: false, required: false });

const withDash = (f: Field, list: { value: string | number; name: string }[]) => (list.some((o) => o.value === f.value) ? list : [{ value: f.value as number, name: '–' }, ...list]);

export function fillChoices(fields: Field[], choices: Choices): Field[] {
  return fields.map((f) => {
    switch (f.type) {
      case 'qualityProfile':
        return { ...f, type: 'select', selectOptions: withDash(f, choices.profiles.map((p) => ({ value: p.id, name: p.name }))) };
      case 'rootFolder':
        return { ...f, type: 'select', selectOptions: choices.roots.map((r) => ({ value: r.path, name: r.path })) };
      case 'seriesTag':
      case 'movieTag':
        return { ...f, type: 'select', selectOptions: withDash(f, choices.tags.map((t) => ({ value: t.id, name: t.label }))) };
      default:
        return f;
    }
  });
}

export const conditionSummary = (spec: Spec): string => [spec.name, spec.negate && t('autotag.negated'), spec.required && t('autotag.isRequired')].filter(Boolean).join(' ');
