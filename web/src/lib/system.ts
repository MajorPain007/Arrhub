import { sabCall, type Call } from './activity.ts';
import { dateTimeText, numberText, sizeText } from './format.ts';
import { has, t } from './i18n.ts';

export function apiBase(id: string, type: string): string {
  return `/api/i/${id}/api/${type === 'prowlarr' ? 'v1' : 'v3'}`;
}

export const hasDisks = (type: string): boolean => type !== 'prowlarr';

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
  if (total < 60) return t('sys.seconds', { s: numberText(total) });
  if (total < 3600) return t('sys.minutes', { m: Math.floor(total / 60), s: Math.floor(total % 60) });
  return t('sys.hours', { h: Math.floor(total / 3600), m: Math.floor((total % 3600) / 60) });
}

export function intervalText(minutes: number): string {
  if (!minutes) return t('sys.manual');
  if (minutes % 1440 === 0) return t('sys.everyDay', { count: minutes / 1440 });
  if (minutes % 60 === 0) return t('sys.everyHour', { count: minutes / 60 });
  return t('sys.everyMinute', { count: minutes });
}

export type Tone = 'ok' | 'err' | 'busy' | 'dim';

export function commandState(c: { status: string; result?: string }): { label: string; tone: Tone } {
  switch (c.status) {
    case 'queued':
      return { label: t('sys.queued'), tone: 'busy' };
    case 'started':
      return { label: t('sys.running'), tone: 'busy' };
    case 'completed':
      return c.result === undefined || c.result === 'successful' ? { label: t('sys.done'), tone: 'ok' } : { label: t('sys.failed'), tone: 'err' };
    case 'failed':
      return { label: t('sys.failed'), tone: 'err' };
    case 'aborted':
    case 'cancelled':
      return { label: t('sys.cancelled'), tone: 'dim' };
    default:
      return { label: t('sys.unknown'), tone: 'dim' };
  }
}

export const validFileName = (name: string): boolean => /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(name);

function checked(name: string): string {
  if (!validFileName(name)) throw new Error(t('sys.badName', { name }));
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
  return `${base}/log?page=${page}&pageSize=50&sortKey=time&sortDirection=descending` + (level ? `&level=${level}` : '');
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

export function backupType(type: string): string {
  const key = `backup.type.${type}`;
  return has(key) ? t(key) : type;
}

export function whenText(iso: string | undefined): string {
  const t = Date.parse(iso ?? '');
  return Number.isNaN(t) || t < 86400000 ? dash : dateTimeText(new Date(t));
}

export const restoreCall = (base: string, id: number): Call => ({ method: 'POST', path: `${base}/system/backup/restore/${id}` });

export const deleteBackupCall = (base: string, id: number): Call => ({ method: 'DELETE', path: `${base}/system/backup/${id}` });

export type Power = 'restart' | 'shutdown';

export const powerCall = (id: string, type: string, power: Power): Call => (type === 'sabnzbd' ? sabCall(id, [['mode', power]]) : { method: 'POST', path: `${apiBase(id, type)}/system/${power}` });

export const resetKeyPath = (id: string): string => `/api/instances/${encodeURIComponent(id)}/resetkey`;

export const restoreUploadPath = (base: string): string => `${base}/system/backup/restore/upload`;

export const maxUpload = 10 << 20;

export function uploadProblem(file: { name: string; size: number }): string {
  if (!/\.zip$/i.test(file.name)) return t('backup.notZip');
  if (file.size > maxUpload) return t('backup.tooLarge', { size: sizeText(file.size), max: sizeText(maxUpload) });
  return '';
}

export function restoreVerdict(status: number): 'ok' | 'key' | 'wait' {
  if (status === 200) return 'ok';
  return status === 401 || status === 403 ? 'key' : 'wait';
}

export type AppLinkKey = 'home' | 'wiki' | 'source';

const homes: Record<string, string> = { sonarr: 'https://sonarr.tv', radarr: 'https://radarr.video', prowlarr: 'https://prowlarr.com' };

export const appLinks = (type: string): [AppLinkKey, string][] => [
  ['home', homes[type]],
  ['wiki', 'https://wiki.servarr.com/' + type],
  ['source', 'https://github.com/' + type],
];
