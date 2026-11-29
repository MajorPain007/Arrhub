import type { Call } from './activity.ts';
import { base } from './detail.ts';
import { command, type ArrType } from './wanted.ts';

export type FileRecord = { id: number; seasonNumber?: number; relativePath: string; path: string; size: number; quality?: { quality?: { name?: string } }; languages?: { name?: string }[] };
export type FileRow = { id: number; name: string; path: string; quality: string; language: string; size: number };
export type RenameRecord = { episodeFileId?: number; movieFileId?: number; existingPath: string; newPath: string };
export type RenameRow = { fileId: number; before: string; after: string };

export const filesUrl = (type: ArrType, instance: string, id: number) => (type === 'sonarr' ? `${base(instance)}/episodefile?seriesId=${id}` : `${base(instance)}/moviefile?movieId=${id}`);

export const renameUrl = (type: ArrType, instance: string, id: number, season?: number) =>
  `${base(instance)}/rename?${type === 'sonarr' ? 'seriesId' : 'movieId'}=${id}${type === 'sonarr' && season !== undefined ? `&seasonNumber=${season}` : ''}`;

export const deleteFileCall = (type: ArrType, instance: string, fileId: number): Call => ({ method: 'DELETE', path: `${base(instance)}/${type === 'sonarr' ? 'episodefile' : 'moviefile'}/${fileId}` });

export function renameCall(type: ArrType, instance: string, id: number, fileIds: number[]): Call {
  return command(instance, type === 'sonarr' ? { name: 'RenameFiles', seriesId: id, files: fileIds } : { name: 'RenameFiles', movieId: id, files: fileIds });
}

export function fileRows(raw: FileRecord[], season?: number): FileRow[] {
  return raw
    .filter((r) => season === undefined || r.seasonNumber === season)
    .map((r) => ({ id: r.id, name: r.relativePath, path: r.path, quality: r.quality?.quality?.name ?? 'Unknown', language: (r.languages ?? []).map((l) => l.name).join(', '), size: r.size }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export function renameRows(type: ArrType, raw: RenameRecord[]): RenameRow[] {
  return raw
    .filter((r) => r.existingPath !== r.newPath)
    .map((r) => ({ fileId: (type === 'sonarr' ? r.episodeFileId : r.movieFileId) ?? 0, before: r.existingPath, after: r.newPath }));
}
