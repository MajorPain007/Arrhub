import type { Call } from './activity.ts';
import type { ArrType } from './wanted.ts';
import { coverUrl } from './detail.ts';
import { t, type Key } from './i18n.ts';

export { monitorValues as monitorOptions } from './detail.ts';

export type Result = { key: string; title: string; year: number; overview: string; id: number; network: string; seasons: number; rating: number; poster: string; raw: Record<string, unknown> };

export type AddForm = {
  rootFolder: string;
  profile: number;
  seriesType: string;
  seasonFolder: boolean;
  monitor: string;
  monitorNewItems: string;
  movieMonitor: string;
  availability: string;
  tags: number[];
  search: boolean;
  searchCutoff: boolean;
};

export type Folder = { id: number; path: string };

export const seriesTypes = ['standard', 'daily', 'anime'];
export const newItems = ['all', 'none'] as const;

const formats: Record<string, string> = { standard: 'S01E05', daily: '2020-05-25', anime: '005' };

export function typeLabel(value: string): string {
  const hint = t(('explain.format.' + value) as Key, { format: formats[value] });
  return t(('list.seriesType.' + value) as Key) + ': ' + hint;
}

export const monitorLabel = (value: string): string => t(`lib.monitor.${value}` as Key);
export const movieMonitors = ['movieOnly', 'movieAndCollection', 'none'];
export const availabilities = ['announced', 'inCinemas', 'released'];

export function addUrls(type: ArrType, instance: string) {
  const base = `/api/i/${encodeURIComponent(instance)}/api/v3`;
  const list = type === 'sonarr' ? 'series' : 'movie';
  return { lookup: `${base}/${list}/lookup?term=`, rootFolders: `${base}/rootfolder`, profiles: `${base}/qualityprofile`, tags: `${base}/tag`, create: `${base}/${list}` };
}

const proxied = /^(?:\/[A-Za-z0-9_-]+){0,3}(\/MediaCoverProxy\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+)$/;
const owned = /^(?:\/[A-Za-z0-9_-]+){0,3}\/MediaCover\/([1-9][0-9]{0,8})\/[A-Za-z0-9._-]+(?:\?(lastWrite=[0-9]+|h=[0-9a-f]+))?$/;
const coverSize: Record<string, string> = { poster: 'poster-250.jpg', fanart: 'fanart-360.jpg', banner: 'banner-70.jpg' };

export function proxiedImage(instance: string, url = ''): string {
  const hit = proxied.exec(url);
  return hit ? `/api/i/${encodeURIComponent(instance)}${hit[1]}` : '';
}

const hosted = /^https:\/\/image\.tmdb\.org\/t\/p\/\w+\/([\w-]+\.(?:jpg|png))$/;

export function hostedPoster(images: unknown): string {
  const list = Array.isArray(images) ? (images as { coverType?: string; remoteUrl?: unknown }[]) : [];
  const hit = hosted.exec(String(list.find((i) => i.coverType === 'poster')?.remoteUrl ?? ''));
  return hit ? `https://image.tmdb.org/t/p/w342/${hit[1]}` : '';
}

export const searchDelay = 400;
export const searchable = (term: string) => term.trim().length >= 3;

type Rating = { value?: number };

function ratingOf(type: ArrType, ratings: Record<string, unknown> | undefined): number {
  if (type === 'sonarr') return Number((ratings as Rating | undefined)?.value ?? 0);
  const r = ratings as { tmdb?: Rating; imdb?: Rating } | undefined;
  return Number(r?.tmdb?.value ?? r?.imdb?.value ?? 0);
}

function posterOf(instance: string, images: unknown): string {
  const list = Array.isArray(images) ? (images as { coverType?: string; url?: string }[]) : [];
  const base = `/api/i/${encodeURIComponent(instance)}`;
  for (const kind of Object.keys(coverSize)) {
    for (const i of list) {
      if (i.coverType !== kind || typeof i.url !== 'string' || i.url.includes('..')) continue;
      const proxy = proxied.exec(i.url)?.[1];
      if (proxy) return base + proxy;
      const mine = owned.exec(i.url);
      if (mine) return coverUrl(instance, Number(mine[1]), coverSize[kind], mine[2]);
    }
  }
  return '';
}

export function lookupResults(type: ArrType, raw: Record<string, unknown>[], instance = ''): Result[] {
  const idField = type === 'sonarr' ? 'tvdbId' : 'tmdbId';
  const seen = new Set<unknown>();
  return raw
    .filter((r) => r[idField] && !seen.has(r[idField]) && seen.add(r[idField]))
    .map((r) => ({
      key: String(r[idField]),
      title: String(r.title ?? ''),
      year: Number(r.year ?? 0),
      overview: String(r.overview ?? ''),
      id: Number(r.id ?? 0),
      network: String((type === 'sonarr' ? r.network : r.studio) ?? ''),
      seasons: type === 'sonarr' ? Number((r.statistics as { seasonCount?: number } | undefined)?.seasonCount ?? 0) : 0,
      rating: ratingOf(type, r.ratings as Record<string, unknown> | undefined),
      poster: posterOf(instance, r.images),
      raw: r,
    }));
}

export function tagLabel(input: string): string {
  const label = input.trim().toLowerCase().replace(/\s+/g, '-');
  return /^[a-z0-9-]+$/.test(label) ? label : '';
}

export function addCall(type: ArrType, instance: string, result: Result, f: AddForm): Call {
  const { path: _path, added: _added, id: _id, ...suggestion } = result.raw;
  const chosen = { qualityProfileId: f.profile, rootFolderPath: f.rootFolder, monitored: true, tags: f.tags };
  const body =
    type === 'sonarr'
      ? { ...suggestion, ...chosen, seasonFolder: f.seasonFolder, seriesType: f.seriesType, monitorNewItems: f.monitorNewItems, addOptions: { monitor: f.monitor, searchForMissingEpisodes: f.search, searchForCutoffUnmetEpisodes: f.searchCutoff } }
      : { ...suggestion, ...chosen, minimumAvailability: f.availability, addOptions: { monitor: f.movieMonitor, searchForMovie: f.search } };
  return { method: 'POST', path: addUrls(type, instance).create, body };
}
