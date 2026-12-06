export type SelectOption = { value: number | string; name: string; hint?: string; order?: number };

export type Field = {
  name: string;
  label?: string;
  helpText?: string;
  helpTextWarning?: string;
  helpLink?: string;
  type: string;
  value?: unknown;
  advanced?: boolean;
  hidden?: string;
  privacy?: string;
  isFloat?: boolean;
  unit?: string;
  placeholder?: string;
  selectOptions?: SelectOption[];
  selectOptionsProviderAction?: string;
  order?: number;
};

export type Failure = { propertyName?: string; errorMessage: string; isWarning?: boolean };

export type Draft = Record<string, unknown>;

export type Kind = 'text' | 'secret' | 'number' | 'checkbox' | 'select' | 'multi' | 'tag' | 'textarea' | 'keyValue' | 'unsupported';

type Pair = { key: string; value: string };

const textTypes = ['textbox', 'url', 'path', 'filePath'];

export function kindOf(field: Field): Kind {
  if (field.type === 'password') return 'secret';
  if (textTypes.includes(field.type)) return field.privacy === 'password' || field.privacy === 'apiKey' ? 'secret' : 'text';
  switch (field.type) {
    case 'number':
    case 'checkbox':
    case 'tag':
      return field.type;
    case 'select':
      return Array.isArray(field.value) ? 'multi' : 'select';
    case 'textArea':
      return 'textarea';
    case 'keyValueList':
      return 'keyValue';
  }
  return 'unsupported';
}

function isSet(value: unknown): boolean {
  return value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0);
}

export function isShown(field: Field): boolean {
  if (field.hidden === 'hidden') return false;
  if (field.hidden === 'hiddenIfNotSet') return isSet(field.value);
  return true;
}

export function isVisible(field: Field, advanced: boolean, failures: Failure[]): boolean {
  return isShown(field) && (advanced || field.advanced !== true || failuresFor(failures, field.name).length > 0);
}

function editorValue(field: Field): unknown {
  const v = field.value;
  switch (kindOf(field)) {
    case 'checkbox':
      return v === true;
    case 'multi':
      return [...(v as unknown[])];
    case 'tag':
      return Array.isArray(v) ? v.join(', ') : '';
    case 'keyValue':
      return Array.isArray(v) ? v.map((p: { key?: unknown; value?: unknown }) => ({ key: String(p?.key ?? ''), value: String(p?.value ?? '') })) : [];
    default:
      return v === null || v === undefined ? '' : String(v);
  }
}

export function draftOf(fields: Field[]): Draft {
  const draft: Draft = {};
  for (const f of fields) if (kindOf(f) !== 'unsupported') draft[f.name] = editorValue(f);
  return draft;
}

function storedValue(field: Field, edited: unknown): unknown {
  switch (kindOf(field)) {
    case 'number':
      return edited === '' ? null : Number(edited);
    case 'select': {
      const option = field.selectOptions?.find((o) => String(o.value) === edited);
      if (option) return option.value;
      return typeof field.value === 'number' ? Number(edited) : edited;
    }
    case 'multi':
      return [...(edited as unknown[])];
    case 'tag':
      return String(edited)
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
    case 'keyValue':
      return (edited as Pair[]).filter((p) => p.key.trim() !== '').map((p) => ({ key: p.key, value: p.value }));
    default:
      return edited;
  }
}

export function fieldsFrom(fields: Field[], draft: Draft): Field[] {
  return fields.map((f) => {
    if (kindOf(f) === 'unsupported' || !(f.name in draft)) return { ...f };
    const edited = draft[f.name];
    if (JSON.stringify(edited) === JSON.stringify(editorValue(f))) return { ...f };
    return { ...f, value: storedValue(f, edited) };
  });
}

export function failuresFor(failures: Failure[], name: string): Failure[] {
  return failures.filter((f) => (f.propertyName ?? '').toLowerCase() === name.toLowerCase());
}

export function otherFailures(failures: Failure[], fields: Field[]): Failure[] {
  const names = new Set(fields.map((f) => f.name.toLowerCase()));
  return failures.filter((f) => !names.has((f.propertyName ?? '').toLowerCase()));
}

export function optionsOf(answer: unknown): SelectOption[] {
  const options = (answer as { options?: unknown } | null)?.options;
  return Array.isArray(options) ? (options as SelectOption[]) : [];
}
