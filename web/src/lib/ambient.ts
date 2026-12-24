import { pageOf } from './apps.ts';
import { heroUrl } from './detail.ts';
import type { Instance } from './instances.ts';
import type { Latest, Overview } from './overview.ts';
import type { Route } from './router.ts';

export type Backdrop = { src: string | null; tint: string };
export type TitleArt = { instance: string; id: number; version: string };

export const backdrops = ['mountain-stars', 'winter-tree', 'aurora-lapland', 'aurora-lake', 'fog-woods', 'fog-forest', 'desert-sky', 'star-trails'].map((n) => `/assets/backdrops/${n}.webp`);

export const rotateEvery = 45_000;

const arr = (type: string) => type === 'sonarr' || type === 'radarr';

const changing = ['logs', 'settings', 'diagnostics', 'api'];

export function rotates(route: Route, instances: Instance[] | null): boolean {
  if (route.page !== 'app') return changing.includes(route.page);
  const instance = instances?.find((i) => i.id === route.id);
  if (!instance) return false;
  return !arr(instance.type) || route.area === 'settings' || route.area === 'system';
}

const pick = <T>(list: T[], rand: number, step = 0): T | undefined => list[(Math.min(Math.floor(rand * list.length), list.length - 1) + step) % list.length];

export function ambientFor(route: Route, instances: Instance[] | null, latest: Latest[] | null, rand: number, step = 0, art: TitleArt | null = null): Backdrop {
  if (rotates(route, instances)) {
    const own = route.page === 'app' ? instances?.find((i) => i.id === route.id) : undefined;
    const tint = own?.type ?? '';
    if (!instances || !latest) return { src: '', tint };
    const shown = new Set(instances.filter((i) => arr(i.type) && !i.hideDashboard && (!own || !arr(own.type) || i.id === own.id)).map((i) => i.id));
    const pics = latest.filter((l) => shown.has(l.instance)).map((l) => heroUrl(l.instance, l.id, l.fanartVersion));
    return { src: pick(pics.length ? pics : backdrops, rand, step)!, tint };
  }
  latest ??= [];
  if (route.page !== 'app' && route.page !== 'notfound') {
    return { src: latest[0] ? heroUrl(latest[0].instance, latest[0].id, latest[0].fanartVersion) : '', tint: '' };
  }
  if (route.page !== 'app') return { src: '', tint: '' };
  const instance = instances?.find((i) => i.id === route.id);
  if (!instance) return { src: '', tint: '' };
  const page = pageOf(instance.type, route);
  if (page === 'detail' && route.item) return { src: art?.instance === instance.id && art.id === route.item ? heroUrl(art.instance, art.id, art.version) : null, tint: instance.type };
  const chosen = pick(latest.filter((l) => l.instance === instance.id), rand);
  return { src: chosen ? heroUrl(chosen.instance, chosen.id, chosen.fanartVersion) : '', tint: instance.type };
}

export function latestOf(o: Overview): Latest[] {
  const seen = new Set(o.latest.map((l) => `${l.instance}/${l.id}`));
  return [...o.latest, ...o.instances.flatMap((i) => i.latest).filter((l) => !seen.has(`${l.instance}/${l.id}`))];
}
