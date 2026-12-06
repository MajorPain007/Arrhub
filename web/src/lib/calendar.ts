import type { Call } from './activity.ts';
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

export const calendarViews: { key: CalendarView; label: string }[] = [
  { key: 'month', label: 'Month' },
  { key: 'week', label: 'Week' },
  { key: 'forecast', label: 'Forecast' },
  { key: 'day', label: 'Day' },
  { key: 'agenda', label: 'Agenda' },
];

function shifted(day: string, by: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + by));
}

const addDays = (anchor: Date, by: number) => new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + by);

export function visibleDays(view: CalendarView, anchor: Date, firstDay: number): string[] {
  if (view === 'month' || view === 'agenda') return monthGrid(anchor.getFullYear(), anchor.getMonth(), firstDay).flat().map((c) => c.day);
  if (view === 'day') return [dayKey(anchor)];
  const start = view === 'week' ? addDays(anchor, -((anchor.getDay() - firstDay + 7) % 7)) : anchor;
  return Array.from({ length: 7 }, (_, i) => dayKey(addDays(start, i)));
}

export function stepAnchor(view: CalendarView, anchor: Date, by: number): Date {
  if (view === 'month' || view === 'agenda') return new Date(anchor.getFullYear(), anchor.getMonth() + by, 1);
  return addDays(anchor, by * (view === 'day' ? 1 : 7));
}

export function calendarUrl(days: string[], only?: string): string {
  return `/api/calendar?start=${shifted(days[0], -1)}&end=${shifted(days[days.length - 1], 1)}${only ? `&instance=${encodeURIComponent(only)}` : ''}`;
}

export function byDay(items: CalendarItem[]): Map<string, CalendarItem[]> {
  const days = new Map<string, CalendarItem[]>();
  for (const it of items) {
    const key = dayKey(new Date(it.date));
    days.set(key, [...(days.get(key) ?? []), it]);
  }
  return days;
}

const instanceColors = 6;

export function colorOf(instance: string, ids: string[]): string {
  const i = ids.indexOf(instance);
  return `var(--c${(i < 0 ? 0 : i) % instanceColors + 1})`;
}

export const statusLabels: Record<CalendarItem['status'], string> = {
  downloaded: 'Downloaded',
  missing: 'Missing',
  upcoming: 'Upcoming',
  unmonitored: 'Unmonitored',
};

export const kindLabels: Record<CalendarItem['kind'], string> = {
  episode: 'Episode',
  cinema: 'In cinemas',
  digital: 'Digital release',
  physical: 'Physical release',
};

export function clockOf(date: Date, hour12: boolean): string {
  const h = date.getHours();
  const m = date.getMinutes();
  if (!hour12) return `${pad(h)}:${pad(m)}`;
  return `${h % 12 || 12}${m ? `:${pad(m)}` : ''}${h < 12 ? 'am' : 'pm'}`;
}

export function timeRange(item: CalendarItem, hour12: boolean): string {
  const start = new Date(item.date);
  const from = clockOf(start, hour12);
  return item.runtime ? `${from} - ${clockOf(new Date(start.getTime() + item.runtime * 60000), hour12)}` : from;
}

export type DisplayStatus = 'downloaded' | 'downloading' | 'onair' | 'unaired' | 'unmonitored' | 'missing';

export function displayStatus(item: CalendarItem, downloading: boolean, now: Date): DisplayStatus {
  if (item.status === 'downloaded') return 'downloaded';
  if (downloading) return 'downloading';
  const start = new Date(item.date).getTime();
  const wanted = item.status === 'upcoming' || item.status === 'missing';
  if (wanted && item.kind === 'episode' && item.runtime && start <= now.getTime() && now.getTime() < start + item.runtime * 60000) return 'onair';
  return item.status === 'upcoming' ? 'unaired' : item.status;
}

export const displayLabels: Record<DisplayStatus, string> = {
  unaired: 'Unaired',
  onair: 'On Air',
  downloading: 'Downloading',
  unmonitored: 'Unmonitored',
  missing: 'Missing',
  downloaded: 'Downloaded',
};

export const shownItems = (items: CalendarItem[], monitoredOnly: boolean): CalendarItem[] => (monitoredOnly ? items.filter((i) => i.status !== 'unmonitored') : items);

export function collapseEpisodes(items: CalendarItem[]): CalendarItem[] {
  const groups = new Map<string, CalendarItem[]>();
  for (const it of items) {
    if (it.kind !== 'episode') continue;
    const key = `${it.instance}/${it.seriesId}/${dayKey(new Date(it.date))}`;
    groups.set(key, [...(groups.get(key) ?? []), it]);
  }
  const out: CalendarItem[] = [];
  for (const it of items) {
    const group = it.kind === 'episode' ? groups.get(`${it.instance}/${it.seriesId}/${dayKey(new Date(it.date))}`)! : [it];
    if (group.length < 2) out.push(it);
    else if (group[0] === it) out.push({ ...it, episode: `${group.length} episodes`, episodeTitle: undefined, status: group.some((g) => g.status === 'missing') ? 'missing' : it.status });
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

export function uiPrefs(config: { firstDayOfWeek?: number; timeFormat?: string } | null): { firstDay: number; hour12: boolean } {
  return { firstDay: config?.firstDayOfWeek ?? 0, hour12: !config?.timeFormat?.includes('HH') };
}

export const calendarOptionsKey = 'arrhub.calendar.options';
export const calendarViewKey = 'arrhub.calendar.view';
export const calendarFilterKey = 'arrhub.calendar.filter';

export type CalendarOptions = { collapse: boolean; info: boolean; finale: boolean; special: boolean; cutoff: boolean; color: boolean };

export const calendarOptionLabels: { key: keyof CalendarOptions; label: string; help: string }[] = [
  { key: 'collapse', label: 'Collapse Multiple Episodes', help: 'Collapse multiple episodes airing on the same day' },
  { key: 'info', label: 'Show Episode Information', help: 'Show episode title and number' },
  { key: 'finale', label: 'Icon for Finales', help: 'Show a mark for series, season and midseason finales' },
  { key: 'special', label: 'Icon for Specials', help: 'Show a mark for special episodes (season 0)' },
  { key: 'cutoff', label: 'Icon for Cutoff Unmet', help: "Show a mark for files when the cutoff hasn't been met" },
  { key: 'color', label: 'Full Color Events', help: 'Color the entire event with the status color, instead of just the left edge' },
];

const optionDefaults: CalendarOptions = { collapse: false, info: true, finale: true, special: true, cutoff: true, color: false };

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

export function storedView(raw: string | null): CalendarView {
  const v = raw?.replaceAll('"', '');
  return calendarViews.find((c) => c.key === v)?.key ?? 'month';
}

export const storedMonitoredOnly = (raw: string | null): boolean => raw !== 'false';
