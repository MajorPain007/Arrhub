import { t } from './i18n.ts';

export type Health = { source?: string; type: string; message: string; wikiUrl?: string };

export type Counts = { errors: number; warnings: number };

export function countHealth(items: Health[]): Counts {
  const count = (type: string) => items.filter((h) => h.type.toLowerCase() === type).length;
  return { errors: count('error'), warnings: count('warning') };
}

export function healthLabel(c: Counts): string {
  const n = c.errors + c.warnings;
  return n ? String(n) : '';
}

export function healthTitle(c: Counts): string {
  const parts = [c.errors ? t('health.errors', { count: c.errors }) : '', c.warnings ? t('health.warnings', { count: c.warnings }) : ''];
  return parts.filter(Boolean).join(', ');
}

export type State = 'ok' | 'warn' | 'err' | 'unknown';

export function stateOf(c: Counts | null | undefined): State {
  if (c === undefined) return 'unknown';
  if (c === null || c.errors > 0) return 'err';
  return c.warnings > 0 ? 'warn' : 'ok';
}

export const breathes = (state: State): boolean => state === 'warn' || state === 'err';

export function healthPath(type: string, id: string): string | null {
  if (type === 'sonarr' || type === 'radarr') return `/api/i/${id}/api/v3/health`;
  if (type === 'prowlarr') return `/api/i/${id}/api/v1/health`;
  if (type === 'sabnzbd') return `/api/i/${id}/api?mode=version&output=json`;
  return type === 'seerr' ? `/api/i/${id}/api/v1/status` : null;
}

export function countsOf(body: unknown): Counts {
  return Array.isArray(body) ? countHealth(body) : { errors: 0, warnings: 0 };
}

export function tipOf(name: string, c: Counts | null | undefined): string {
  return `${name} · ${c && (c.errors || c.warnings) ? healthTitle(c) : t(`health.${stateOf(c)}`)}`;
}
