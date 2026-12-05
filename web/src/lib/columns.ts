import { size } from './activity.ts';
import { runtimeText } from './facts.ts';
import { addedDate, type LibDownload, type LibItem } from './library.ts';
import type { ArrType } from './wanted.ts';

export type Column = { key: string; label: string; sort: boolean };
export type CellContext = { profiles: Map<number, string>; tags: Map<number, string>; downloads?: Map<number, LibDownload> };

const labels: Record<string, string> = {
  status: 'Status',
  title: 'Title',
  type: 'Type',
  network: 'Network',
  profile: 'Quality Profile',
  next: 'Next Airing',
  previous: 'Previous Airing',
  language: 'Original Language',
  added: 'Added',
  seasons: 'Seasons',
  folder: 'Season Folder',
  episodes: 'Episodes',
  count: 'Episode Count',
  latest: 'Latest Season',
  year: 'Year',
  path: 'Path',
  size: 'Size',
  genres: 'Genres',
  rating: 'Rating',
  certification: 'Certification',
  groups: 'Release Groups',
  tags: 'Tags',
  scene: 'Scene Numbering',
  monitorNew: 'Monitor New Seasons',
  actions: 'Actions',
  originalTitle: 'Original Title',
  collection: 'Collection',
  studio: 'Studio',
  inCinemas: 'In Cinemas',
  digital: 'Digital Release',
  physical: 'Physical Release',
  runtime: 'Runtime',
  minAvailability: 'Minimum Availability',
  release: 'Release Status',
  tmdb: 'TMDb Rating',
  imdb: 'IMDb Rating',
  tomato: 'Tomato Rating',
  trakt: 'Trakt Rating',
  popularity: 'Popularity',
};

const keys: Record<ArrType, string[]> = {
  sonarr: 'status title type network profile next previous language added seasons folder episodes count latest year path size genres rating certification groups tags scene monitorNew actions'.split(' '),
  radarr: 'title originalTitle collection studio profile language added year inCinemas digital physical runtime minAvailability path size genres release status tmdb imdb tomato trakt popularity certification groups tags actions'.split(' '),
};

const defaults: Record<ArrType, string[]> = {
  sonarr: ['status', 'title', 'network', 'profile', 'next', 'seasons', 'episodes', 'size', 'actions'],
  radarr: ['title', 'studio', 'profile', 'status', 'size', 'actions'],
};

export const columnsOf = (type: ArrType): Column[] => keys[type].map((key) => ({ key, label: key === 'groups' && type === 'radarr' ? 'Release Group' : labels[key], sort: key !== 'tags' && key !== 'actions' }));

export const defaultColumns = (type: ArrType): string[] => [...defaults[type]];

export const columnsKey = (type: ArrType) => `arrhub.library.columns.${type}`;

function known(allowed: string[], raw: string | null, fallback: string[]): string[] {
  try {
    const list = JSON.parse(raw ?? 'null');
    if (Array.isArray(list)) return [...new Set(list)].filter((k): k is string => allowed.includes(k));
  } catch {}
  return fallback;
}

export function storedColumns(type: ArrType, raw: string | null): string[] {
  const list = known(keys[type], raw, defaultColumns(type));
  return list.includes('title') ? list : ['title', ...list];
}

export function toggleColumn(type: ArrType, list: string[], key: string): string[] {
  if (!keys[type].includes(key) || key === 'title') return list;
  if (list.includes(key)) return list.filter((k) => k !== key);
  const at = list.indexOf('actions');
  return at < 0 || key === 'actions' ? [...list, key] : [...list.slice(0, at), key, ...list.slice(at)];
}

export function moveColumn(list: string[], key: string, delta: -1 | 1): string[] {
  const at = list.indexOf(key);
  const to = at + delta;
  if (at < 0 || to < 0 || to >= list.length) return list;
  const out = [...list];
  [out[at], out[to]] = [out[to], out[at]];
  return out;
}

const info: Record<ArrType, string[]> = {
  sonarr: 'year network profile next previous added seasons path size tags progress'.split(' '),
  radarr: 'year studio profile inCinemas digital physical tmdb imdb tomato trakt tags progress'.split(' '),
};

const infoLabels: Record<string, string> = { ...labels, inCinemas: 'Cinema Release Date', digital: 'Digital Release Date', physical: 'Physical Release Date', progress: 'Detailed Progress Bar' };

export const infoOptions = (type: ArrType): { key: string; label: string }[] => info[type].map((key) => ({ key, label: infoLabels[key] }));

export const defaultInfo = (_type: ArrType): string[] => ['year'];

export const infoKey = (type: ArrType) => `arrhub.library.info.${type}`;

export const storedInfo = (type: ArrType, raw: string | null): string[] => known(info[type], raw, defaultInfo(type));

const capital = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : '');
const yesNo = (b: boolean): string => (b ? 'Yes' : 'No');
const number = (n: number): string => (n ? String(n) : '');
const oneDecimal = (n: number): string => (n ? n.toFixed(1) : '');
const percentOfTen = (n: number): string => (n ? `${Math.round(n * 10)}%` : '');
const availability: Record<string, string> = { announced: 'Announced', inCinemas: 'In Cinemas', released: 'Released' };

const statusText = (type: ArrType, i: LibItem, ctx: CellContext): string => {
  if (type === 'sonarr') return capital(i.status);
  const d = ctx.downloads?.get(i.id);
  if (d) return d.status === 'queued' ? 'Queued' : 'Downloading';
  return !i.files && i.status !== 'released' ? 'Unreleased' : i.info;
};

const episodesText = (i: LibItem, ctx: CellContext): string => {
  const queued = ctx.downloads?.get(i.id)?.queued;
  return queued ? `${i.files} + ${queued} / ${i.episodes}` : i.info;
};

export function cellText(type: ArrType, key: string, i: LibItem, ctx: CellContext): string {
  switch (key) {
    case 'title':
      return i.title;
    case 'status':
      return statusText(type, i, ctx);
    case 'release':
      return capital(i.status);
    case 'type':
      return capital(i.seriesType);
    case 'network':
    case 'studio':
      return i.maker;
    case 'profile':
      return ctx.profiles.get(i.profileId) ?? '';
    case 'tags':
      return i.tagIds.map((t) => ctx.tags.get(t) ?? t).join(', ');
    case 'next':
      return addedDate(i.next);
    case 'previous':
      return addedDate(i.previous);
    case 'added':
      return addedDate(i.added);
    case 'inCinemas':
      return addedDate(i.inCinemas);
    case 'digital':
      return addedDate(i.digital);
    case 'physical':
      return addedDate(i.physical);
    case 'language':
      return i.language;
    case 'seasons':
      return number(i.seasons);
    case 'folder':
      return yesNo(i.seasonFolder);
    case 'scene':
      return yesNo(i.scene);
    case 'episodes':
      return episodesText(i, ctx);
    case 'count':
      return number(i.total);
    case 'latest':
      return number(i.latestSeason);
    case 'year':
      return number(i.year);
    case 'path':
      return i.path;
    case 'size':
      return i.size ? size(i.size) : '0 B';
    case 'genres':
      return i.genres;
    case 'certification':
      return i.certification;
    case 'groups':
      return i.groups;
    case 'collection':
      return i.collection;
    case 'originalTitle':
      return i.originalTitle;
    case 'runtime':
      return runtimeText(i.runtime);
    case 'monitorNew':
      return i.monitorNew === 'all' || i.monitorNew === 'none' ? capital(i.monitorNew) : i.monitorNew;
    case 'minAvailability':
      return availability[i.minAvailability] ?? i.minAvailability;
    case 'rating':
      return percentOfTen(i.rating);
    case 'tmdb':
      return percentOfTen(i.tmdb);
    case 'trakt':
      return percentOfTen(i.trakt);
    case 'imdb':
      return oneDecimal(i.imdb);
    case 'tomato':
      return i.tomato ? `${Math.round(i.tomato)}%` : '';
    case 'popularity':
      return oneDecimal(i.popularity);
    default:
      return '';
  }
}

export const infoLines = (type: ArrType, list: string[], i: LibItem, ctx: CellContext): string[] =>
  list.filter((k) => k !== 'progress' && info[type].includes(k)).map((k) => cellText(type, k, i, ctx)).filter(Boolean);
