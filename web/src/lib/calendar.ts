import type { Call } from './activity.ts';
import { timeText } from './format.ts';
import { t } from './i18n.ts';
import type { AppRoute } from './router.ts';
import { rssSyncCall } from './library.ts';
import { command } from './wanted.ts';

export type CalendarItem = {
  key: string;
  instance: string;
  type: 'sonarr' | 'radarr';
  kind: 'episode' | 'cinema' | 'digital' | 'physical';
  title: string;
  episode?: string;
  episodeTitle?: string;
  date: string;
  status: 'downloaded' | 'missing' | 'upcoming' | 'unmonitored';
  seriesId?: number;
  movieId?: number;
  runtime?: number;
  finale?: string;
  special?: boolean;
  cutoffUnmet?: boolean;
  premiere?: boolean;
  monitored: boolean;
  genres?: string[];
  certification?: string;
  id: number;
};

export function calendarRoute(item: CalendarItem): AppRoute {
  const route: AppRoute = { page: 'app', id: item.instance, area: 'library', item: item.type === 'sonarr' ? item.seriesId : item.movieId };
  return item.type === 'sonarr' ? { ...route, episode: item.id } : route;
}

export type Calendar = { items: CalendarItem[]; errors: { instance: string; error: string }[] };

export type Cell = { day: string; inMonth: boolean };

const pad = (n: number) => String(n).padStart(2, '0');

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function monthGrid(year: number, month: number, firstDay = 1): Cell[][] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() - firstDay + 7) % 7;
  const weeks = Math.ceil((lead + new Date(year, month + 1, 0).getDate()) / 7);
  const rows: Cell[][] = [];
  for (let w = 0; w < weeks; w++) {
    rows.push(Array.from({ length: 7 }, (_, i) => {
      const d = new Date(year, month, 1 - lead + w * 7 + i);
      return { day: dayKey(d), inMonth: d.getMonth() === month };
    }));
  }
  return rows;
}

export type CalendarView = 'month' | 'week' | 'forecast' | 'day' | 'agenda';

export const calendarViews: CalendarView[] = ['month', 'week', 'forecast', 'day', 'agenda'];

function shifted(day: string, by: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + by));
}

const addDays = (anchor: Date, by: number) => new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + by);

export function visibleDays(view: CalendarView, anchor: Date, firstDay: number): string[] {
  if (view === 'agenda') return Array.from({ length: 33 }, (_, i) => dayKey(addDays(anchor, i - 1)));
  if (view === 'month') return monthGrid(anchor.getFullYear(), anchor.getMonth(), firstDay).flat().map((c) => c.day);
  if (view === 'day') return [dayKey(anchor)];
  const start = addDays(anchor, view === 'week' ? -((anchor.getDay() - firstDay + 7) % 7) : -1);
  return Array.from({ length: 7 }, (_, i) => dayKey(addDays(start, i)));
}

export function stepAnchor(view: CalendarView, anchor: Date, by: number): Date {
  if (view === 'month') return new Date(anchor.getFullYear(), anchor.getMonth() + by, 1);
  return addDays(anchor, by * (view === 'day' ? 1 : 7));
}

export function calendarUrl(days: string[], only?: string): string {
  const url = `/api/calendar?start=${shifted(days[0], -1)}&end=${shifted(days[days.length - 1], 1)}`;
  return only ? `${url}&instance=${encodeURIComponent(only)}` : url;
}

export const startOf = (it: CalendarItem): Date => (it.kind === 'episode' ? new Date(it.date) : new Date(`${it.date.slice(0, 10)}T00:00:00`));

export const dayOf = (it: CalendarItem): string => dayKey(startOf(it));

export function byDay(items: CalendarItem[]): Map<string, CalendarItem[]> {
  const days = new Map<string, CalendarItem[]>();
  for (const it of items) {
    const key = dayOf(it);
    days.set(key, [...(days.get(key) ?? []), it]);
  }
  return days;
}

const instanceColors = 6;

export const kindLabel = (kind: CalendarItem['kind']): string => t(`calendar.kind.${kind}`);

export function timeRange(item: CalendarItem): string {
  const start = new Date(item.date);
  const from = timeText(start);
  return item.runtime ? `${from} - ${timeText(new Date(start.getTime() + item.runtime * 60000))}` : from;
}

export type DisplayStatus = 'downloaded' | 'downloading' | 'onair' | 'unaired' | 'unmonitored' | 'missing' | 'missingUnmonitored';

export function displayStatus(item: CalendarItem, downloading: boolean, now: Date): DisplayStatus {
  const movie = item.type === 'radarr';
  if (item.status === 'downloaded') return movie && !item.monitored ? 'unmonitored' : 'downloaded';
  if (downloading) return 'downloading';
  const start = new Date(item.date).getTime();
  if (movie && item.status === 'unmonitored') return start > now.getTime() ? 'unaired' : 'missingUnmonitored';
  const wanted = item.status === 'upcoming' || item.status === 'missing';
  if (wanted && !movie && item.runtime && start <= now.getTime() && now.getTime() < start + item.runtime * 60000) return 'onair';
  return item.status === 'upcoming' ? 'unaired' : item.status;
}

const legends: Record<CalendarItem['type'], DisplayStatus[]> = {
  sonarr: ['unaired', 'unmonitored', 'onair', 'missing', 'downloading', 'downloaded'],
  radarr: ['downloaded', 'unmonitored', 'missing', 'missingUnmonitored', 'downloading', 'unaired'],
};

export function displayLabel(status: DisplayStatus, type: CalendarItem['type']): string {
  return status === 'missingUnmonitored' ? t('calendar.movie.missingUnmonitored') : type === 'radarr' && status !== 'onair' ? t(`calendar.movie.${status}`) : t(`calendar.status.${status}`);
}

export const legendOf = (type: CalendarItem['type']): { status: DisplayStatus; label: string }[] => legends[type].map((status) => ({ status, label: displayLabel(status, type) }));

export const shownItems = (items: CalendarItem[], monitoredOnly: boolean): CalendarItem[] => (monitoredOnly ? items.filter((i) => i.monitored) : items);

const groupKey = (it: CalendarItem) => `${it.instance}/${it.seriesId}/${dayOf(it)}`;

export function collapseEpisodes(items: CalendarItem[]): CalendarItem[] {
  const groups = new Map<string, CalendarItem[]>();
  for (const it of items) {
    if (it.kind !== 'episode') continue;
    groups.set(groupKey(it), [...(groups.get(groupKey(it)) ?? []), it]);
  }
  const out: CalendarItem[] = [];
  for (const it of items) {
    const group = it.kind === 'episode' ? groups.get(groupKey(it))! : [it];
    if (group.length < 2) out.push(it);
    else if (group[0] === it) out.push({ ...it, episode: t('calendar.episodes', { count: group.length }), episodeTitle: undefined, status: group.some((g) => g.status === 'missing') ? 'missing' : it.status });
  }
  return out;
}

export function missingSearchCalls(items: CalendarItem[]): Call[] {
  const ids = new Map<string, { type: CalendarItem['type']; ids: Set<number> }>();
  for (const it of items) {
    if (it.status !== 'missing') continue;
    const entry = ids.get(it.instance) ?? { type: it.type, ids: new Set<number>() };
    entry.ids.add(it.type === 'sonarr' ? it.id : (it.movieId ?? it.id));
    ids.set(it.instance, entry);
  }
  return [...ids].map(([instance, e]) =>
    command(instance, e.type === 'sonarr' ? { name: 'EpisodeSearch', episodeIds: [...e.ids] } : { name: 'MoviesSearch', movieIds: [...e.ids] }),
  );
}

export const rssSyncCalls = (instanceIds: string[]): Call[] => instanceIds.map(rssSyncCall);

export const calendarOptionsKey = 'arrhub.calendar.options';
export const calendarViewKey = 'arrhub.calendar.view';
export const calendarFilterKey = 'arrhub.calendar.filter';

const optionDefaults = { collapse: false, info: true, movieInfo: true, cinema: true, digital: true, physical: true, finale: false, special: false, cutoff: false, color: false };

export type CalendarOptions = typeof optionDefaults;

const optionKeys: Record<CalendarItem['type'], (keyof CalendarOptions)[]> = {
  sonarr: ['collapse', 'info', 'finale', 'special', 'cutoff', 'color'],
  radarr: ['movieInfo', 'cinema', 'digital', 'physical', 'cutoff', 'color'],
};

export const calendarOptionLabels = (types: CalendarItem['type'][]): { key: keyof CalendarOptions; label: string; help: string }[] =>
  [...new Set(types.flatMap((type) => optionKeys[type]))].map((key) => ({ key, label: t(`calendar.option.${key}`), help: t(`calendar.optionHelp.${key}`) }));

export function calendarOptions(raw: string | null): CalendarOptions {
  let stored: unknown;
  try {
    stored = JSON.parse(raw ?? 'null');
  } catch {
    return { ...optionDefaults };
  }
  const out = { ...optionDefaults };
  if (!stored || typeof stored !== 'object') return out;
  for (const key of Object.keys(out) as (keyof CalendarOptions)[]) {
    const v = (stored as Record<string, unknown>)[key];
    if (typeof v === 'boolean') out[key] = v;
  }
  return out;
}

export function storedView(raw: string | null, fallback: CalendarView = 'week'): CalendarView {
  const v = raw?.replaceAll('"', '');
  return calendarViews.find((c) => c === v) ?? fallback;
}

export const storedMonitoredOnly = (raw: string | null): boolean => raw !== 'false';
