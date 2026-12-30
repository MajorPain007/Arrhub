import { dateText, numberText, sizeText } from './format.ts';
import { columnLabel, type LibDownload, type LibItem } from './library.ts';
import { has, t, type Key } from './i18n.ts';
import { capital, runtimeText, stateText } from './facts.ts';
import { known } from './pick.ts';
import type { ArrType } from './wanted.ts';

export type Column = { key: string; label: string; sort: boolean };
export type CellContext = { profiles: Map<number, string>; tags: Map<number, string>; downloads?: Map<number, LibDownload> };

const keys: Record<ArrType, string[]> = {
  sonarr: ['status', 'title', 'type', 'network', 'profile', 'next', 'previous', 'language', 'added', 'seasons', 'folder', 'episodes', 'count', 'latest', 'year', 'path', 'size', 'genres', 'rating', 'certification', 'groups', 'tags', 'scene', 'monitorNew', 'actions'],
  radarr: ['title', 'originalTitle', 'collection', 'studio', 'profile', 'language', 'added', 'year', 'inCinemas', 'digital', 'physical', 'runtime', 'minAvailability', 'path', 'size', 'genres', 'release', 'status', 'tmdb', 'imdb', 'tomato', 'trakt', 'popularity', 'certification', 'groups', 'tags', 'actions'],
};

const defaults: Record<ArrType, string[]> = {
  sonarr: ['status', 'title', 'network', 'profile', 'next', 'seasons', 'episodes', 'size', 'actions'],
  radarr: ['title', 'studio', 'profile', 'status', 'size', 'actions'],
};

export const columnsOf = (type: ArrType): Column[] => keys[type].map((key) => ({ key, label: key === 'groups' && type === 'radarr' ? t('act.col.group') : columnLabel(key), sort: key !== 'tags' && key !== 'actions' }));

export const defaultColumns = (type: ArrType): string[] => [...defaults[type]];

export const columnsKey = (type: ArrType) => `arrhub.library.columns.${type}`;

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
  sonarr: ['year', 'network', 'profile', 'next', 'previous', 'added', 'seasons', 'path', 'size', 'tags', 'progress', 'search'],
  radarr: ['year', 'studio', 'profile', 'inCinemas', 'digital', 'physical', 'tmdb', 'imdb', 'tomato', 'trakt', 'tags', 'progress', 'search'],
};

const cardInfo = ['title', 'monitored'];

const posterInfo: Record<ArrType, string[]> = {
  sonarr: ['progress', 'title', 'monitored', 'profile', 'tags', 'search'],
  radarr: ['progress', 'title', 'monitored', 'profile', 'inCinemas', 'digital', 'physical', 'tmdb', 'imdb', 'tomato', 'trakt', 'tags', 'search'],
};

export type InfoOption = { key: string; label: string; help: string };

export function infoOptions(type: ArrType, poster: boolean): InfoOption[] {
  const keys = poster ? posterInfo[type] : [...cardInfo, ...info[type]];
  return keys.map((key) => {
    const help = [`lib.showHelp.${key}`, `lib.showHelp.${key}.${type}`].find(has);
    return { key, label: t(`lib.show.${key}` as Key), help: poster && help ? t(help as Key) : '' };
  });
}

export const infoKey = (type: ArrType) => `arrhub.library.info.${type}`;

export const defaultInfo = (type: ArrType): string[] => (type === 'sonarr' ? ['monitored', 'profile', 'next'] : ['monitored', 'profile']);

export const storedInfo = (type: ArrType, raw: string | null): string[] => known([...cardInfo, ...info[type]], raw, defaultInfo(type));

const yesNo = (b: boolean): string => (b ? t('lib.yes') : t('lib.no'));
const number = (n: number): string => (n ? String(n) : '');
const oneDecimal = (n: number): string => (n ? numberText(n) : '');
const percentOfTen = (n: number): string => (n ? `${Math.round(n * 10)}%` : '');

const statusText = (type: ArrType, i: LibItem, ctx: CellContext): string => {
  if (type === 'sonarr') return capital(stateText(i.status));
  const d = ctx.downloads?.get(i.id);
  if (d) return d.status === 'queued' ? t('lib.queued') : t('calendar.status.downloading');
  return !i.files && i.status !== 'released' ? t('lib.unreleased') : i.info;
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
      return capital(stateText(i.status));
    case 'type':
      return capital(stateText(i.seriesType));
    case 'network':
    case 'studio':
      return i.maker;
    case 'profile':
      return ctx.profiles.get(i.profileId) ?? '';
    case 'tags':
      return i.tagIds.map((id) => ctx.tags.get(id) ?? id).join(', ');
    case 'next':
      return dateText(i.next);
    case 'previous':
      return dateText(i.previous);
    case 'added':
      return dateText(i.added);
    case 'inCinemas':
      return dateText(i.inCinemas);
    case 'digital':
      return dateText(i.digital);
    case 'physical':
      return dateText(i.physical);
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
      return sizeText(i.size ?? 0);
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
      return stateText(i.monitorNew);
    case 'minAvailability':
      return stateText(i.minAvailability);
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
  list.filter((k) => !['progress', 'search'].includes(k) && info[type].includes(k)).map((k) => cellText(type, k, i, ctx)).filter(Boolean);
