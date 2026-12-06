import type { Call } from './activity.ts';

export function apiBase(id: string, type: string): string {
  return `/api/i/${id}/api/${type === 'prowlarr' ? 'v1' : 'v3'}`;
}

export function commandCall(base: string, name: string): Call {
  return { method: 'POST', path: `${base}/command`, body: { name } };
}

const dash = '–';

export function durationText(s: string | undefined): string {
  const m = /^(?:(\d+)\.)?(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/.exec(s ?? '');
  if (!m) return dash;
  const days = Number(m[1] ?? 0);
  if (days > 3650) return dash;
  const total = ((days * 24 + Number(m[2])) * 60 + Number(m[3])) * 60 + Number(m[4]);
  if (total < 60) return `${total.toFixed(1)} s`;
  if (total < 3600) return `${Math.floor(total / 60)} min ${Math.floor(total % 60)} s`;
  return `${Math.floor(total / 3600)} h ${Math.floor((total % 3600) / 60)} min`;
}

export function intervalText(minutes: number): string {
  if (!minutes) return 'manual';
  const unit = (n: number, word: string) => (n === 1 ? `every ${word}` : `every ${n} ${word}s`);
  if (minutes % 1440 === 0) return unit(minutes / 1440, 'day');
  if (minutes % 60 === 0) return unit(minutes / 60, 'hour');
  return unit(minutes, 'minute');
}

export function bytesText(n: number): string {
  if (!Number.isFinite(n)) return '?';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return i === 0 ? `${n} B` : `${n.toFixed(1)} ${units[i]}`;
}

export type Tone = 'ok' | 'err' | 'busy' | 'dim';

export function commandState(c: { status: string; result?: string }): { label: string; tone: Tone } {
  switch (c.status) {
    case 'queued':
      return { label: 'Queued', tone: 'busy' };
    case 'started':
      return { label: 'Running', tone: 'busy' };
    case 'completed':
      return c.result === 'successful' ? { label: 'Done', tone: 'ok' } : { label: 'Failed', tone: 'err' };
    case 'failed':
      return { label: 'Failed', tone: 'err' };
    case 'aborted':
    case 'cancelled':
      return { label: 'Cancelled', tone: 'dim' };
    default:
      return { label: 'Unknown', tone: 'dim' };
  }
}

export const validFileName = (name: string): boolean => /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(name);

function checked(name: string): string {
  if (!validFileName(name)) throw new Error(`"${name}" is not a plain file name`);
  return name;
}

export const logFilesPath = (base: string, updater = false): string => `${base}/log/file${updater ? '/update' : ''}`;

export function logFilePath(base: string, name: string, updater = false): string {
  return `${logFilesPath(base, updater)}/${checked(name)}`;
}

export type LogClear = 'events' | 'files' | 'updater';

const clearNames: Record<LogClear, string> = { events: 'ClearLog', files: 'DeleteLogFiles', updater: 'DeleteUpdateLogFiles' };

export const clearCall = (base: string, what: LogClear): Call => commandCall(base, clearNames[what]);

export function logPagePath(base: string, page: number, level?: string): string {
  return `${base}/log?page=${page}&pageSize=50&sortKey=time&sortDirection=descending${level ? `&level=${level}` : ''}`;
}

export function tailLines(text: string, max: number): { text: string; dropped: number } {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const dropped = Math.max(0, lines.length - max);
  return dropped ? { text: lines.slice(dropped).join('\n'), dropped } : { text, dropped };
}

export function backupPath(id: string, b: { type: string; name: string }): string {
  return `/api/i/${id}/backup/${checked(b.type)}/${checked(b.name)}`;
}

export function downloadName(disposition: string | null, fallback: string): string {
  const star = /filename\*\s*=\s*[^']*'[^']*'([^;]+)/i.exec(disposition ?? '');
  const plain = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(disposition ?? '');
  let name = '';
  try {
    name = star ? decodeURIComponent(star[1].trim()) : (plain?.[1] ?? plain?.[2] ?? '').trim();
  } catch {
    name = '';
  }
  return name.split(/[\\/]/).pop() || fallback;
}

export function blocklistPath(base: string, page: number): string {
  return `${base}/blocklist?page=${page}&pageSize=50&sortKey=date&sortDirection=descending`;
}

export function blocklistRemove(base: string, ids: number[]): Call {
  return ids.length === 1 ? { method: 'DELETE', path: `${base}/blocklist/${ids[0]}` } : { method: 'DELETE', path: `${base}/blocklist/bulk`, body: { ids } };
}

export function whenText(iso: string | undefined): string {
  const t = Date.parse(iso ?? '');
  return Number.isNaN(t) || t < 86400000 ? dash : new Date(t).toLocaleString();
}

export const restoreCall = (base: string, id: number): Call => ({ method: 'POST', path: `${base}/system/backup/restore/${id}` });

export const deleteBackupCall = (base: string, id: number): Call => ({ method: 'DELETE', path: `${base}/system/backup/${id}` });

export const restartCall = (base: string): Call => ({ method: 'POST', path: `${base}/system/restart` });

export const restoreUploadPath = (base: string): string => `${base}/system/backup/restore/upload`;

export const maxUpload = 10 << 20;

export function uploadProblem(file: { name: string; size: number }): string {
  if (!/\.zip$/i.test(file.name)) return 'Choose the .zip file of a backup.';
  if (file.size > maxUpload) return `The file is ${bytesText(file.size)}. arrhub passes uploads up to ${bytesText(maxUpload)}; restore larger backups in the app itself.`;
  return '';
}

export function restoreVerdict(status: number): 'ok' | 'key' | 'wait' {
  if (status === 200) return 'ok';
  return status === 401 || status === 403 ? 'key' : 'wait';
}
