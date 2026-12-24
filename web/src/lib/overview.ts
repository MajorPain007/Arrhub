import type { QueueItem } from './activity.ts';
import { sizeText } from './format.ts';
import { dayKey, dayOf, startOf, type CalendarItem } from './calendar.ts';
import { countHealth, stateOf, type Counts, type Health, type State } from './health.ts';
import type { Instance } from './instances.ts';
import type { AddedStatus } from './library.ts';
import { t } from './i18n.ts';
import { hrefFor } from './router.ts';

export type Totals = { series: number; episodes: number; movies: number; size: number; queue: number; speed: number };

export type Disk = { name: string; free: number; total: number };

export type OverviewInstance = Totals & {
  id: string;
  type: string;
  name: string;
  short: string;
  reachable: boolean;
  version: string;
  errors: string[];
  hideDashboard?: boolean;
  health: Health[];
  paused: boolean;
  disks: Disk[];
  latest: Latest[];
};

export type Latest = { instance: string; type: string; id: number; title: string; added: string; posterVersion?: string; fanartVersion?: string };

export type Overview = { instances: OverviewInstance[]; totals: Totals; latest: Latest[] };

export type Tile = { i: OverviewInstance; state: State; ready: boolean };

const zero: Totals = { series: 0, episodes: 0, movies: 0, size: 0, queue: 0, speed: 0 };

export function tilesOf(o: Overview | null, instances: Instance[] | null, health: Record<string, Counts | null | undefined>): Tile[] {
  if (o) return o.instances.map((i) => ({ i, state: stateOf(i.reachable ? countHealth(i.health) : null), ready: true }));
  return (instances ?? []).map((n) => ({
    i: { ...zero, id: n.id, type: n.type, name: n.name, short: n.short, reachable: true, version: '', errors: [], health: [], paused: false, disks: [], latest: [] },
    state: stateOf(health[n.id]),
    ready: false,
  }));
}

export const latestFor = (o: Overview, only?: string): Latest[] => (only ? (o.instances.find((i) => i.id === only)?.latest ?? []) : o.latest);

export function latestStatus(o: Overview | null, only?: string): AddedStatus {
  if (!o) return 'loading';
  const arr = o.instances.filter((i) => (i.type === 'sonarr' || i.type === 'radarr') && (!only || i.id === only));
  return arr.length > 0 && arr.every((i) => !i.reachable) ? 'unreachable' : 'ready';
}

export const overviewInterval = 60000;

export type Attention = { key: string; level: 'err' | 'warn'; text: string; href: string };

const failed = (d: QueueItem) => [d.status, d.state, d.sab?.status].some((s) => /fail/i.test(s ?? ''));

export function attention(o: Overview, queue: QueueItem[]): Attention[] {
  const names = new Map(o.instances.map((i) => [i.id, i.name || i.id]));
  const list: Attention[] = [];
  for (const i of o.instances) {
    const name = i.name || i.id;
    if (!i.reachable) {
      list.push({ key: `${i.id}/down`, level: 'err', text: i.errors[0] ?? t('overview.unreachable', { name }), href: hrefFor({ page: 'app', id: i.id }) });
      continue;
    }
    i.health.forEach((h, n) => {
      list.push({ key: `${i.id}/health/${n}`, level: h.type.toLowerCase() === 'error' ? 'err' : 'warn', text: `${name}: ${h.message}`, href: hrefFor(i.type === 'prowlarr' ? { page: 'app', id: i.id } : { page: 'app', id: i.id, area: 'system', sub: 'status' }) });
    });
  }
  for (const d of queue.filter((q) => failed(q) && names.has(q.instance))) {
    list.push({ key: `${d.key}/failed`, level: 'err', text: t('overview.failed', { name: names.get(d.instance) ?? '', title: d.title }), href: hrefFor({ page: 'app', id: d.instance, area: 'activity' }) });
  }
  return list.sort((a, b) => (a.level === b.level ? 0 : a.level === 'err' ? -1 : 1));
}

const week = 7 * 24 * 3600 * 1000;

export function upcoming(items: CalendarItem[], now: Date, n: number): CalendarItem[] {
  const from = now.getTime();
  const today = dayKey(now);
  return items
    .filter((i) => {
      const t = startOf(i).getTime();
      return (t >= from || (i.kind !== 'episode' && dayOf(i) === today)) && t <= from + week;
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, n);
}

export function upcomingUrl(now: Date): string {
  const at = (by: number) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + by));
  return `/api/calendar?start=${at(-1)}&end=${at(8)}`;
}

export function freeText(disks: Disk[]): string {
  return disks.length ? sizeText(Math.min(...disks.map((d) => d.free))) : '';
}
