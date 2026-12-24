import type { Call } from './activity.ts';
import { base, newestFirst } from './detail.ts';
import { formatRows, type ReleaseRow } from './releases.ts';
import { command, episodeCode, type ArrType } from './wanted.ts';
import { t } from './i18n.ts';

export type Named = { id?: number; name?: string };
export type QualityValue = { quality?: { id?: number; name?: string; source?: string; resolution?: number }; revision?: { version: number; real: number; isRepack: boolean } };
export type FileRecord = { id: number; seasonNumber?: number; relativePath: string; path: string; size: number; quality?: QualityValue; languages?: Named[]; releaseGroup?: string; customFormatScore?: number; customFormats?: { id?: number; name?: string }[] };
export type FileEpisode = { id: number; seasonNumber: number; episodeNumber: number; title: string; episodeFileId?: number };
export type FileRow = { id: number; name: string; path: string; episode: string; quality: string; languages: string; releaseGroup: string; size: number; score: number; formats: ReleaseRow['formats']; record: FileRecord };
export type FileEdit = { languages?: { id: number; name: string }[]; quality?: QualityValue; releaseGroup?: string };
export type RenameRecord = { episodeFileId?: number; movieFileId?: number; seasonNumber?: number; episodeNumbers?: number[]; existingPath: string; newPath: string };
export type RenameRow = { fileId: number; before: string; after: string };

export const filesUrl = (type: ArrType, instance: string, id: number) => (type === 'sonarr' ? `${base(instance)}/episodefile?seriesId=${id}` : `${base(instance)}/moviefile?movieId=${id}`);

export const renameUrl = (type: ArrType, instance: string, id: number, season?: number) =>
  `${base(instance)}/rename?${type === 'sonarr' ? 'seriesId' : 'movieId'}=${id}` + (type === 'sonarr' && season !== undefined ? '&seasonNumber=' + season : '');

export const deleteFileCall = (type: ArrType, instance: string, fileId: number): Call => ({ method: 'DELETE', path: `${base(instance)}/${type === 'sonarr' ? 'episodefile' : 'moviefile'}/${fileId}` });

export function renameCall(type: ArrType, instance: string, id: number, fileIds: number[]): Call {
  return command(instance, type === 'sonarr' ? { name: 'RenameFiles', seriesId: id, files: fileIds } : { name: 'RenameFiles', movieId: id, files: fileIds });
}

function episodeLabel(eps: FileEpisode[]): string {
  if (eps.length === 0) return '';
  const code = (e: FileEpisode) => episodeCode(e.seasonNumber, e.episodeNumber);
  return eps.length === 1 ? `${code(eps[0])} ${eps[0].title}` : eps.map(code).join(', ');
}

export function fileRows(raw: FileRecord[], season?: number, episodes: FileEpisode[] = [], scores: Map<number, number> = new Map()): FileRow[] {
  const newest = new Map<number, FileEpisode>();
  for (const e of episodes) {
    const best = e.episodeFileId === undefined ? undefined : newest.get(e.episodeFileId);
    if (e.episodeFileId !== undefined && (!best || newestFirst(e, best) < 0)) newest.set(e.episodeFileId, e);
  }
  const first = (id: number) => newest.get(id);
  return raw
    .filter((r) => season === undefined || r.seasonNumber === season)
    .map((r) => ({
      id: r.id,
      name: r.relativePath,
      path: r.path,
      episode: episodeLabel(episodes.filter((e) => e.episodeFileId === r.id)),
      quality: qualityText(r.quality),
      languages: (r.languages ?? []).map((l) => l.name).join(', '),
      releaseGroup: r.releaseGroup ?? '',
      size: r.size,
      score: r.customFormatScore ?? 0,
      formats: formatRows(r.customFormats, scores),
      record: r,
    }))
    .sort((a, b) => {
      const x = first(a.id);
      const y = first(b.id);
      if (x && y) return newestFirst(x, y);
      if (x || y) return x ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true });
    });
}

export const sortByScore = (rows: FileRow[], direction: 'asc' | 'desc'): FileRow[] => [...rows].sort((a, b) => (direction === 'asc' ? a.score - b.score : b.score - a.score));

export function bulkFilesCall(type: ArrType, instance: string, records: FileRecord[], edit: FileEdit): Call {
  if (records.length === 0 || Object.keys(edit).length === 0) throw new Error(t('files.nothingToChange'));
  return { method: 'PUT', path: `${base(instance)}/${type === 'sonarr' ? 'episodefile' : 'moviefile'}/bulk`, body: records.map((r) => ({ ...r, ...edit })) };
}

export function qualityChoices(defs: { quality: { id: number; name: string; source: string; resolution: number } }[]): { key: string; label: string; value: QualityValue }[] {
  const seen = new Set<number>();
  return defs
    .filter((d) => !seen.has(d.quality.id) && seen.add(d.quality.id))
    .map((d) => ({ key: String(d.quality.id), label: d.quality.name, value: { quality: d.quality, revision: { version: 1, real: 0, isRepack: false } } }));
}

const isProper = (q?: QualityValue) => (q?.revision?.version ?? 1) > 1;
const isReal = (q?: QualityValue) => (q?.revision?.real ?? 0) > 0;

function qualityText(q?: QualityValue): string {
  return [q?.quality?.name ?? t('lib.unknown'), isProper(q) && t('files.proper'), isReal(q) && t('files.real')].filter(Boolean).join(' ');
}

export function presetOf(records: FileRecord[]): { languages: number[]; quality: string; proper: boolean; real: boolean } {
  const same = <T>(values: T[], fallback: T) => (new Set(values.map((v) => JSON.stringify(v))).size === 1 ? values[0] : fallback);
  return {
    languages: same(records.map((r) => (r.languages ?? []).flatMap((l) => l.id ?? [])), []),
    quality: same(records.map((r) => String(r.quality?.quality?.id ?? '')), ''),
    proper: records.every((r) => isProper(r.quality)),
    real: records.every((r) => isReal(r.quality)),
  };
}

export const withRevision = (value: QualityValue, proper: boolean, real: boolean): QualityValue => ({ ...value, revision: { version: proper ? 2 : 1, real: real ? 1 : 0, isRepack: false } });

export function languageChoices(raw: { id: number; name: string }[]): { id: number; name: string }[] {
  const last = (l: { name: string }) => (/^Any$/.test(l.name) ? 1 : /^Unknown$/.test(l.name) ? 2 : 0);
  return raw
    .filter((l) => l.id > 0 || last(l) > 0)
    .sort((a, b) => last(a) - last(b) || a.name.localeCompare(b.name));
}

export function renameRows(type: ArrType, raw: RenameRecord[]): RenameRow[] {
  return raw
    .filter((r) => r.existingPath !== r.newPath)
    .sort((a, b) => newestFirst({ seasonNumber: a.seasonNumber ?? 0, episodeNumber: Math.max(0, ...(a.episodeNumbers ?? [])) }, { seasonNumber: b.seasonNumber ?? 0, episodeNumber: Math.max(0, ...(b.episodeNumbers ?? [])) }))
    .map((r) => ({ fileId: (type === 'sonarr' ? r.episodeFileId : r.movieFileId) ?? 0, before: r.existingPath, after: r.newPath }));
}

export type Part = { text: string; changed: boolean };

const tokens = (s: string) => s.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]/gu) ?? [];

function merged(texts: string[], keep: boolean[]): Part[] {
  const out: Part[] = [];
  texts.forEach((text, i) => {
    const changed = !keep[i];
    if (out.length && out[out.length - 1].changed === changed) out[out.length - 1].text += text;
    else out.push({ text, changed });
  });
  return out;
}

export function diffName(before: string, after: string): { before: Part[]; after: Part[] } {
  const a = tokens(before);
  const b = tokens(after);
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
  }
  const keepA = a.map(() => false);
  const keepB = b.map(() => false);
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) keepA[i++] = keepB[j++] = true;
    else if (common[i + 1][j] >= common[i][j + 1]) i++;
    else j++;
  }
  return { before: merged(a, keepA), after: merged(b, keepB) };
}
