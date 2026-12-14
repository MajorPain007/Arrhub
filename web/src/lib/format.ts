import { createSubscriber } from 'svelte/reactivity';
import type { Lang } from './i18n.ts';

export type Formats = { date: string; time: string; decimal: string; weekStart: string };
export type Resolved = { lang: Lang; date: string; time: '24h' | '12h'; decimal: 'comma' | 'point'; weekStart: 'monday' | 'sunday' };

export const DATE_FORMATS = ['DD.MM.YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY', 'MM/D/YYYY', 'DD/MM/YYYY', 'DD-MM-YYYY', 'DD MMM YYYY', 'MMM D YYYY'] as const;
export const TIME_FORMATS = ['24h', '12h'] as const;
export const DECIMALS = ['comma', 'point'] as const;
export const WEEK_STARTS = ['monday', 'sunday'] as const;
export const noFormats: Formats = { date: '', time: '', decimal: '', weekStart: '' };

export type System = Omit<Resolved, 'lang'>;

const sundayRegions = /^(US|CA|MX|BR|JP|KR|TW|HK|PH|IL|IN|ZA)$/;

export function systemFormats(region?: string): System {
  const day = new Intl.DateTimeFormat(region, { year: 'numeric', month: '2-digit', day: '2-digit' });
  const [year, month, date] = 'YYYY-MM-DD'.split('-');
  const tokens: Record<string, string> = { year, month, day: date };
  const clock = new Intl.DateTimeFormat(region, { hour: 'numeric' }).resolvedOptions().hourCycle;
  const place = new Intl.Locale(day.resolvedOptions().locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
  return {
    date: day.formatToParts(new Date(2026, 11, 4)).map((p) => tokens[p.type] ?? p.value).join(''),
    time: clock === 'h23' || clock === 'h24' ? '24h' : '12h',
    decimal: (1.5).toLocaleString(region).includes(',') ? 'comma' : 'point',
    weekStart: ((place.getWeekInfo?.() ?? place.weekInfo)?.firstDay ?? (sundayRegions.test(place.maximize().region ?? '') ? 7 : 1)) === 7 ? 'sunday' : 'monday',
  };
}

export function resolveFormats(choice: Formats, system: System, lang: Lang): Resolved {
  return {
    lang,
    date: choice.date || system.date,
    time: (choice.time || system.time) as Resolved['time'],
    decimal: (choice.decimal || system.decimal) as Resolved['decimal'],
    weekStart: (choice.weekStart || system.weekStart) as Resolved['weekStart'],
  };
}

let current: Resolved = resolveFormats(noFormats, systemFormats('en-US'), 'en');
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

export function withoutYear(pattern: string): string {
  const tokens = [...pattern.matchAll(/YYYY|MMM|MM|DD|D/g)];
  const i = tokens.findIndex((m) => m[0] === 'YYYY');
  if (i < 0) return pattern;
  if (i === 0) return (pattern.slice(0, tokens[0].index) + pattern.slice(tokens[1]?.index ?? pattern.length)).trim();
  const end = tokens[i - 1].index + tokens[i - 1][0].length;
  return pattern.slice(0, end) + (pattern[end] === '.' ? '.' : '');
}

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
  const pattern = withYear ? f.date : withoutYear(f.date);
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
