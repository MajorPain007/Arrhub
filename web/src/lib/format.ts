import { createSubscriber } from 'svelte/reactivity';
import { lang, t } from './i18n.ts';

export type Formats = { shortDateFormat: string; longDateFormat: string; timeFormat: string; calendarWeekColumnHeader: string; showRelativeDates: boolean; firstDayOfWeek: number };

export const defaultFormats: Formats = {
  shortDateFormat: 'MMM D YYYY',
  longDateFormat: 'dddd, MMMM D YYYY',
  timeFormat: 'h(:mm)a',
  calendarWeekColumnHeader: 'ddd M/D',
  showRelativeDates: true,
  firstDayOfWeek: 0,
};

let current = defaultFormats;
let changed = () => {};
const track = createSubscriber((update) => {
  changed = update;
  return () => (changed = () => {});
});

function now(): Formats {
  track();
  return current;
}

export function useFormats(next: Formats): void {
  current = next;
  changed();
}

export const locale = (): string => lang().replace('_', '-');

export const firstWeekday = (): number => now().firstDayOfWeek;

const pad = (n: number) => String(n).padStart(2, '0');

const dayTokens = /YYYY|MMMM|MMM|MM|M|DD|D|dddd|ddd/g;

function dated(value: Date | string): Date | null {
  const d = value instanceof Date ? value : new Date(value);
  return !value || Number.isNaN(d.getTime()) ? null : d;
}

function patterned(d: Date, pattern: string): string {
  const name = (options: Intl.DateTimeFormatOptions) => d.toLocaleDateString(locale(), options);
  const parts: Record<string, () => string> = {
    YYYY: () => String(d.getFullYear()),
    MMMM: () => name({ month: 'long' }),
    MMM: () => name({ month: 'short' }),
    MM: () => pad(d.getMonth() + 1),
    M: () => String(d.getMonth() + 1),
    DD: () => pad(d.getDate()),
    D: () => String(d.getDate()),
    dddd: () => name({ weekday: 'long' }),
    ddd: () => name({ weekday: 'short' }),
  };
  return pattern.replace(dayTokens, (token) => parts[token]());
}

function show(value: Date | string, pattern: string): string {
  const d = dated(value);
  return d ? patterned(d, pattern) : '';
}

export const shortDateText = (value: Date | string): string => show(value, now().shortDateFormat);

export const longDateText = (value: Date | string): string => show(value, now().longDateFormat);

export const weekdayText = (value: Date | string): string => show(value, now().calendarWeekColumnHeader);

const dayNumber = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);

export function dayName(value: Date): string {
  const away = dayNumber(value) - dayNumber(new Date());
  if (away === 0) return t('date.today');
  if (away === -1) return t('date.yesterday');
  return away === 1 ? t('date.tomorrow') : patterned(value, 'dddd');
}

export function dateText(value: Date | string): string {
  const d = dated(value);
  if (!d) return '';
  const away = dayNumber(d) - dayNumber(new Date());
  if (!now().showRelativeDates || away < -1 || away > 6) return shortDateText(d);
  if (away === 0) return typeof value === 'string' && !value.includes('T') ? t('date.today') : timeText(d);
  return dayName(d);
}

export function timeText(value: Date | string): string {
  const d = dated(value);
  if (!d) return '';
  const h = d.getHours();
  const m = pad(d.getMinutes());
  if (now().timeFormat.startsWith('H')) return `${pad(h)}:${m}`;
  return `${h % 12 || 12}${m === '00' ? '' : `:${m}`}${h < 12 ? 'am' : 'pm'}`;
}

export function dateTimeText(value: Date | string): string {
  const date = shortDateText(value);
  return date && `${date} ${timeText(value)}`;
}

export function sinceText(value: Date | string): string {
  const d = dated(value);
  if (!d) return '';
  const minutes = (d.getTime() - Date.now()) / 60000;
  const size = Math.abs(minutes);
  const [count, unit]: [number, Intl.RelativeTimeFormatUnit] = size < 45 ? [minutes, 'minute'] : size < 22 * 60 ? [minutes / 60, 'hour'] : size < 26 * 1440 ? [minutes / 1440, 'day'] : size < 320 * 1440 ? [minutes / 43200, 'month'] : [minutes / 525600, 'year'];
  return new Intl.RelativeTimeFormat(locale()).format(Math.round(count), unit);
}

export const numberText = (n: number, digits = 1): string => n.toFixed(digits);

export function sizeText(bytes: number): string {
  if (!Number.isFinite(bytes)) return '?';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
  const i = Math.min(units.length - 1, Math.max(0, Math.floor(Math.log(Math.abs(bytes) || 1) / Math.log(1024))));
  return `${Number((bytes / 1024 ** i).toFixed(1))} ${units[i]}`;
}
