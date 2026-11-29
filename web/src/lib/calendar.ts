import type { AppRoute } from './router.ts';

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

export function monthGrid(year: number, month: number): Cell[][] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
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

function shifted(day: string, by: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + by));
}

export function calendarUrl(grid: Cell[][]): string {
  const days = grid.flat();
  return `/api/calendar?start=${shifted(days[0].day, -1)}&end=${shifted(days[days.length - 1].day, 1)}`;
}

export function byDay(items: CalendarItem[]): Map<string, CalendarItem[]> {
  const days = new Map<string, CalendarItem[]>();
  for (const it of items) {
    const key = dayKey(new Date(it.date));
    days.set(key, [...(days.get(key) ?? []), it]);
  }
  return days;
}

export const instanceColors = 6;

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

export function calendarFor(c: Calendar, id: string): Calendar {
  return { items: c.items.filter((i) => i.instance === id), errors: c.errors.filter((e) => e.instance === id) };
}
