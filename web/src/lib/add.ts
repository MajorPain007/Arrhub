import type { Call } from './activity.ts';
import type { ArrType } from './wanted.ts';

export type Result = { key: string; title: string; year: number; overview: string; id: number; raw: Record<string, unknown> };

export type AddForm = {
  rootFolder: string;
  profile: number;
  seriesType: string;
  seasonFolder: boolean;
  monitor: string;
  availability: string;
  tags: number[];
  search: boolean;
};

export type Folder = { id: number; path: string };

export const seriesTypes = ['standard', 'daily', 'anime'];
export const monitorOptions = ['all', 'future', 'missing', 'existing', 'firstSeason', 'lastSeason', 'pilot', 'none'];
export const availabilities = ['announced', 'inCinemas', 'released'];

export function addUrls(type: ArrType, instance: string) {
  const base = `/api/i/${encodeURIComponent(instance)}/api/v3`;
  const list = type === 'sonarr' ? 'series' : 'movie';
  return { lookup: `${base}/${list}/lookup?term=`, rootFolders: `${base}/rootfolder`, profiles: `${base}/qualityprofile`, tags: `${base}/tag`, create: `${base}/${list}` };
}

export function lookupResults(type: ArrType, raw: Record<string, unknown>[]): Result[] {
  const idField = type === 'sonarr' ? 'tvdbId' : 'tmdbId';
  return raw
    .filter((r) => r[idField])
    .map((r) => ({ key: String(r[idField]), title: String(r.title ?? ''), year: Number(r.year ?? 0), overview: String(r.overview ?? ''), id: Number(r.id ?? 0), raw: r }));
}

export function addCall(type: ArrType, instance: string, result: Result, f: AddForm): Call {
  const { path: _path, added: _added, id: _id, ...suggestion } = result.raw;
  const chosen = { qualityProfileId: f.profile, rootFolderPath: f.rootFolder, monitored: true, tags: f.tags };
  const body =
    type === 'sonarr'
      ? { ...suggestion, ...chosen, seasonFolder: f.seasonFolder, seriesType: f.seriesType, addOptions: { monitor: f.monitor, searchForMissingEpisodes: f.search, searchForCutoffUnmetEpisodes: false } }
      : { ...suggestion, ...chosen, minimumAvailability: f.availability, addOptions: { monitor: 'movieOnly', searchForMovie: f.search } };
  return { method: 'POST', path: addUrls(type, instance).create, body };
}
