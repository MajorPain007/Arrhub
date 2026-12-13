import { createSubscriber } from 'svelte/reactivity';
import type { Lang } from './i18n.ts';

export type Formats = { date: string; time: string; decimal: string; weekStart: string };
export type AppFormats = { instance?: string; date?: string; time?: string; weekStart?: string };
export type Resolved = { lang: Lang; date: string; time: '24h' | '12h'; decimal: 'comma' | 'point'; weekStart: 'monday' | 'sunday' };

export const DATE_FORMATS = ['DD.MM.YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY', 'MM/D/YYYY', 'DD/MM/YYYY', 'DD-MM-YYYY', 'DD MMM YYYY', 'MMM D YYYY'] as const;
export const TIME_FORMATS = ['24h', '12h'] as const;
export const DECIMALS = ['comma', 'point'] as const;
export const WEEK_STARTS = ['monday', 'sunday'] as const;
export const noFormats: Formats = { date: '', time: '', decimal: '', weekStart: '' };

const byLang: Record<Lang, Omit<Resolved, 'lang'>> = {
  de: { date: 'DD.MM.YYYY', time: '24h', decimal: 'comma', weekStart: 'monday' },
  en: { date: 'MMM D YYYY', time: '12h', decimal: 'point', weekStart: 'sunday' },
};

export function resolveFormats(choice: Formats, app: AppFormats | null | undefined, lang: Lang): Resolved {
  const base = byLang[lang];
  return {
    lang,
    date: choice.date || app?.date || base.date,
    time: (choice.time || app?.time || base.time) as Resolved['time'],
    decimal: (choice.decimal || base.decimal) as Resolved['decimal'],
    weekStart: (choice.weekStart || app?.weekStart || base.weekStart) as Resolved['weekStart'],
  };
}

let current: Resolved = resolveFormats(noFormats, null, 'en');
let changed = () => {};
const track = createSubscriber((update) => {
  changed = update;
  return () => (changed = () => {});
});

function now(): Resolved {
  track();
  return current;
}

export function useFormats(next: Resolved): void {
  current = next;
  changed();
}

export const locale = (): Lang => now().lang;

export const firstWeekday = (): 0 | 1 => (now().weekStart === 'monday' ? 1 : 0);

const pad = (n: number) => String(n).padStart(2, '0');

function patterned(value: Date | string, withYear: boolean): string {
  const d = value instanceof Date ? value : new Date(value);
  if (!value || Number.isNaN(d.getTime())) return '';
  const f = now();
  const parts: Record<string, string> = {
    YYYY: String(d.getFullYear()),
    MMM: d.toLocaleDateString(f.lang, { month: 'short' }),
    MM: pad(d.getMonth() + 1),
    DD: pad(d.getDate()),
    D: String(d.getDate()),
  };
  const pattern = withYear ? f.date : f.date.replace(/^YYYY[-/. ]|[-/ ]?YYYY$/, '');
  return pattern.replace(/YYYY|MMM|MM|DD|D/g, (token) => parts[token]);
}

export const dateText = (value: Date | string): string => patterned(value, true);

export const dayText = (value: Date | string): string => patterned(value, false);

export function weekdayText(value: Date | string): string {
  const day = dayText(value);
  return day && `${new Date(value).toLocaleDateString(now().lang, { weekday: 'short' })} ${day}`;
}

export function timeText(value: Date | string): string {
  const d = value instanceof Date ? value : new Date(value);
  if (!value || Number.isNaN(d.getTime())) return '';
  const h = d.getHours();
  if (now().time === '24h') return `${pad(h)}:${pad(d.getMinutes())}`;
  return `${h % 12 || 12}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

export function dateTimeText(value: Date | string): string {
  const date = dateText(value);
  return date && `${date} ${timeText(value)}`;
}

export function numberText(n: number, digits = 1): string {
  const text = n.toFixed(digits);
  return now().decimal === 'comma' ? text.replace('.', ',') : text;
}

export function sizeText(bytes: number): string {
  if (!Number.isFinite(bytes)) return '?';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  const units = ['MB', 'GB', 'TB'];
  let i = 0;
  let n = bytes / 1024 ** 2;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${numberText(n)} ${units[i]}`;
}
