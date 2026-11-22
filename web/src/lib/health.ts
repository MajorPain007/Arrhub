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
  const part = (n: number, word: string) => (n ? `${n} ${word}${n === 1 ? '' : 's'}` : '');
  return [part(c.errors, 'error'), part(c.warnings, 'warning')].filter(Boolean).join(', ');
}

export function healthPath(type: string, id: string): string | null {
  if (type === 'sonarr' || type === 'radarr') return `/api/i/${id}/api/v3/health`;
  return type === 'prowlarr' ? `/api/i/${id}/api/v1/health` : null;
}
