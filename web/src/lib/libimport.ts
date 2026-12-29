import type { Call } from './activity.ts';
import type { Result } from './add.ts';
import type { ArrType } from './wanted.ts';
import { t } from './i18n.ts';

export type Unmapped = { name: string; path: string; relativePath?: string };
export type RootFolderRecord = { id: number; path: string; freeSpace?: number; unmappedFolders?: Unmapped[] };
export type ImportDefaults = { monitor: string; profile: number; seriesType: string; seasonFolder: boolean; availability: string };
export type ImportRow = { path: string; name: string; term: string; matches: Result[]; choice: Result | null; selected: boolean } & ImportDefaults;

export function importUrls(type: ArrType, instance: string) {
  const base = `/api/i/${encodeURIComponent(instance)}/api/v3`;
  const list = type === 'sonarr' ? 'series' : 'movie';
  return { rootFolders: `${base}/rootfolder`, profiles: `${base}/qualityprofile`, lookup: `${base}/${list}/lookup?term=`, create: `${base}/${list}/import` };
}

export const unmappedOf = (roots: RootFolderRecord[], path: string): Unmapped[] =>
  [...(roots.find((r) => r.path === path)?.unmappedFolders ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

export const folderTerm = (name: string): string => name.replace(/\[[^\]]*\]/g, ' ').replace(/[._]/g, ' ').replace(/[()]/g, '').replace(/\s+/g, ' ').trim();

export const canImport = (row: ImportRow): boolean => row.choice !== null && row.choice.id === 0;

export function importRow(folder: Unmapped, matches: Result[], d: ImportDefaults): ImportRow {
  const choice = matches[0] ?? null;
  return { ...d, path: folder.path, name: folder.name, term: folderTerm(folder.name), matches, choice, selected: choice !== null && choice.id === 0 };
}

export const applyDefaults = (rows: ImportRow[], d: ImportDefaults): ImportRow[] => rows.map((r) => ({ ...r, ...d }));

export function importCall(type: ArrType, instance: string, rows: ImportRow[], rootFolder: string): Call {
  const chosen = rows.filter((r) => r.selected && canImport(r));
  if (chosen.length === 0) throw new Error(t('libimport.nothing'));
  const body = chosen.map((r) => {
    const { path: _path, added: _added, id: _id, ...suggestion } = r.choice!.raw;
    const common = { ...suggestion, path: r.path, rootFolderPath: rootFolder, qualityProfileId: r.profile, monitored: r.monitor !== 'none' };
    return type === 'sonarr'
      ? { ...common, seriesType: r.seriesType, seasonFolder: r.seasonFolder, addOptions: { monitor: r.monitor, searchForMissingEpisodes: false, searchForCutoffUnmetEpisodes: false } }
      : { ...common, minimumAvailability: r.availability, addOptions: { monitor: r.monitor, searchForMovie: false } };
  });
  return { method: 'POST', path: importUrls(type, instance).create, body };
}

export function doubled(rows: ImportRow[]): Set<string> {
  const chosen = rows.filter((r) => r.selected && canImport(r));
  const count = new Map<string, number>();
  for (const r of chosen) count.set(r.choice!.key, (count.get(r.choice!.key) ?? 0) + 1);
  return new Set(chosen.filter((r) => count.get(r.choice!.key)! > 1).map((r) => r.path));
}
