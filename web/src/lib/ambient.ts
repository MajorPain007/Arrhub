import { pageOf } from './apps.ts';
import { coverUrl } from './detail.ts';
import type { Instance } from './instances.ts';
import type { Latest, Overview } from './overview.ts';
import type { Route } from './router.ts';

export type Backdrop = { src: string; tint: string };

const fanart = (instance: string, id: number) => coverUrl(instance, id, 'fanart-1280.jpg');

export function ambientFor(route: Route, instances: Instance[] | null, latest: Latest[], rand: number): Backdrop {
  if (route.page === 'overview' || route.page === 'activity' || route.page === 'calendar' || route.page === 'logs') {
    return { src: latest[0] ? fanart(latest[0].instance, latest[0].id) : '', tint: '' };
  }
  if (route.page !== 'app') return { src: '', tint: '' };
  const instance = instances?.find((i) => i.id === route.id);
  if (!instance) return { src: '', tint: '' };
  const page = pageOf(instance.type, route);
  if (page === 'detail' && route.item) return { src: fanart(instance.id, route.item), tint: instance.type };
  if (page === 'settings' || page === 'system') return { src: '', tint: instance.type };
  const own = latest.filter((l) => l.instance === instance.id);
  const pick = own[Math.min(Math.floor(rand * own.length), own.length - 1)];
  return { src: pick ? fanart(pick.instance, pick.id) : '', tint: instance.type };
}

export function latestOf(o: Overview): Latest[] {
  const seen = new Set(o.latest.map((l) => `${l.instance}/${l.id}`));
  return [...o.latest, ...o.instances.flatMap((i) => i.latest).filter((l) => !seen.has(`${l.instance}/${l.id}`))];
}
