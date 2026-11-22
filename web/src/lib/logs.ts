export type LogKind = 'arr' | 'sab' | 'none';

export type SabRow = { time: string; level: string; origin: string; message: string };

export function logKind(type: string): LogKind {
  if (type === 'sonarr' || type === 'radarr' || type === 'prowlarr') return 'arr';
  return type === 'sabnzbd' ? 'sab' : 'none';
}

export function pickInstance(list: { id: string }[], stored: string | null): string {
  return list.find((i) => i.id === stored)?.id ?? list[0]?.id ?? '';
}

export function filterRows<T extends { message: string; logger: string }>(rows: T[], term: string): T[] {
  const t = term.trim().toLowerCase();
  return t ? rows.filter((r) => r.message.toLowerCase().includes(t) || r.logger.toLowerCase().includes(t)) : rows;
}

export function sabLogPath(id: string): string {
  return `/api/i/${id}/api?mode=warnings&output=json`;
}

export function sabRows(body: unknown): SabRow[] {
  const list = (body as { warnings?: unknown } | null | undefined)?.warnings;
  if (!Array.isArray(list)) return [];
  const rows: { at: number; row: SabRow }[] = [];
  for (const w of list) {
    if (typeof w?.text !== 'string' || !w.text || typeof w.time !== 'number') continue;
    const type = String(w.type ?? '').toLowerCase();
    rows.push({ at: w.time, row: { time: new Date(w.time * 1000).toISOString(), level: type === 'warning' ? 'warn' : type, origin: String(w.origin ?? ''), message: w.text } });
  }
  return rows.sort((a, b) => b.at - a.at).map((r) => r.row);
}
