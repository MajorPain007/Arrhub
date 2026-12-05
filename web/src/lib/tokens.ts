export type Scope = 'read' | 'full';

export type ApiToken = {
  id: string;
  name: string;
  scope: Scope;
  created: string;
  lastUsed?: string;
};

export const maxTokenName = 64;

export const scopeHints: Record<Scope, string> = {
  read: 'Only reads: GET on arrhub and on instance endpoints without secrets.',
  full: 'Everything a logged-in user may do, except managing logins and tokens.',
};

const format = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

export function when(iso: string | undefined): string {
  if (!iso) return 'never';
  return (/^\d{4}-\d{2}-\d{2}(T00:00:00(\.0+)?Z)?$/.test(iso) ? dayFormat : format).format(new Date(iso));
}
