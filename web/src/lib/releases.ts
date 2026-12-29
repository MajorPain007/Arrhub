import type { Call } from './activity.ts';
import { base } from './detail.ts';
import { numberText } from './format.ts';
import { t, type Key } from './i18n.ts';
import { safeLink } from './url.ts';

export type ReleaseTarget = { kind: 'episode'; id: number } | { kind: 'season'; seriesId: number; season: number } | { kind: 'movie'; id: number };

export type ReleaseRecord = {
  guid: string;
  indexerId: number;
  indexer?: string;
  title: string;
  size: number;
  ageMinutes: number;
  seeders?: number;
  leechers?: number;
  protocol?: string;
  quality?: { quality?: { name?: string } };
  languages?: { name?: string }[];
  customFormatScore?: number;
  customFormats?: { id?: number; name?: string }[];
  rejected?: boolean;
  rejections?: string[];
  releaseGroup?: string;
  releaseWeight?: number;
  infoUrl?: string;
  fullSeason?: boolean;
  downloadAllowed?: boolean;
  indexerFlags?: number | string[];
};

export type ReleaseRow = {
  key: string;
  guid: string;
  indexerId: number;
  indexer: string;
  title: string;
  quality: string;
  language: string;
  size: number;
  ageMinutes: number;
  age: string;
  seeders: number | null;
  leechers: number | null;
  score: number;
  formats: { name: string; score: number | null }[];
  rejected: boolean;
  rejections: string[];
  protocol: string;
  group: string;
  order: number;
  link?: string;
  pack: boolean;
  allowed: boolean;
  flags: string;
};

export type ReleaseSort = 'protocol' | 'flags' | 'rejected' | 'order' | 'title' | 'indexer' | 'quality' | 'language' | 'size' | 'age' | 'peers' | 'score';

export function releasesUrl(instance: string, target: ReleaseTarget): string {
  if (target.kind === 'episode') return `${base(instance)}/release?episodeId=${target.id}`;
  if (target.kind === 'season') return `${base(instance)}/release?seriesId=${target.seriesId}&seasonNumber=${target.season}`;
  return `${base(instance)}/release?movieId=${target.id}`;
}

const agePart = (n: number, shown: string, one: Key, many: Key) => `${shown} ${t(n === 1 ? one : many)}`;

export function ageLabel(minutes: number): string {
  const days = Math.floor(minutes / 1440);
  const hours = minutes / 60;
  if (days >= 2) return agePart(days, String(days), 'age.day', 'age.days');
  if (hours >= 2) return agePart(hours, numberText(hours), 'age.hour', 'age.hours');
  return agePart(Math.round(minutes), String(Math.round(minutes)), 'age.minute', 'age.minutes');
}

export const rowStep = 100;

export function scoresOf(profile: { formatItems?: { format: number; score: number }[] } | undefined): Map<number, number> {
  return new Map((profile?.formatItems ?? []).map((f) => [f.format, f.score]));
}

export function formatRows(list: { id?: number; name?: string }[] | undefined, scores: Map<number, number>): ReleaseRow['formats'] {
  return (list ?? [])
    .filter((f): f is { id?: number; name: string } => !!f.name)
    .map((f) => ({ name: f.name, score: f.id === undefined ? null : (scores.get(f.id) ?? null) }))
    .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity) || a.name.localeCompare(b.name));
}

export async function profileScores(get: (url: string) => Promise<unknown>, instance: string, target: ReleaseTarget): Promise<Map<number, number>> {
  const api = base(instance);
  let owner: string;
  if (target.kind === 'movie') owner = `${api}/movie/${target.id}`;
  else if (target.kind === 'season') owner = `${api}/series/${target.seriesId}`;
  else owner = api + '/series/' + ((await get(`${api}/episode/${target.id}`)) as { seriesId: number }).seriesId;
  const { qualityProfileId } = (await get(owner)) as { qualityProfileId: number };
  return scoresOf((await get(`${api}/qualityprofile/${qualityProfileId}`)) as Parameters<typeof scoresOf>[0]);
}

export const signedScore = (score: number, formats: number): string => (score > 0 ? `+${score}` : score < 0 ? String(score) : formats ? '+0' : '');

export function formatsTip(row: Pick<ReleaseRow, 'formats'>): string {
  if (!row.formats.length) return t('release.noFormats');
  return row.formats.map((f) => (f.score === null ? f.name : `${f.name}: ${f.score > 0 ? '+' : ''}${f.score}`)).join('\n');
}

const flagNames = ['Freeleech', 'Halfleech', 'Double Upload', 'Internal', 'Scene', 'Freeleech 75%', 'Freeleech 25%', 'Nuked', 'Subtitles'];

const flagText = (flags: number | string[] | undefined): string => (Array.isArray(flags) ? flags : flagNames.filter((_, n) => (flags ?? 0) & (1 << n))).join(', ');

export function releaseRows(raw: ReleaseRecord[], scores: Map<number, number> = new Map()): ReleaseRow[] {
  const seen = new Map<string, number>();
  return raw.map((r, place) => {
    const id = `${r.indexerId}/${r.guid}`;
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    return {
      key: n ? `${id}#${n}` : id,
      guid: r.guid,
      indexerId: r.indexerId,
      indexer: r.indexer ?? '',
      title: r.title ?? '',
      quality: r.quality?.quality?.name ?? t('lib.unknown'),
      language: (r.languages ?? []).map((l) => l.name).join(', '),
      size: r.size ?? 0,
      ageMinutes: r.ageMinutes ?? 0,
      age: ageLabel(r.ageMinutes ?? 0),
      seeders: r.seeders ?? null,
      leechers: r.leechers ?? null,
      score: r.customFormatScore ?? 0,
      formats: formatRows(r.customFormats, scores),
      rejected: r.rejected ?? false,
      rejections: r.rejections ?? [],
      protocol: r.protocol ?? '',
      group: r.releaseGroup ?? '',
      order: r.releaseWeight ?? place,
      link: safeLink(r.infoUrl ?? '') ?? undefined,
      pack: r.fullSeason ?? false,
      allowed: r.downloadAllowed ?? true,
      flags: flagText(r.indexerFlags),
    };
  });
}

const text = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

const compare: Record<ReleaseSort, (a: ReleaseRow, b: ReleaseRow) => number> = {
  protocol: (a, b) => text(a.protocol, b.protocol),
  flags: (a, b) => text(a.flags, b.flags),
  rejected: (a, b) => a.rejections.length - b.rejections.length,
  order: (a, b) => a.order - b.order,
  title: (a, b) => text(a.title, b.title),
  indexer: (a, b) => text(a.indexer, b.indexer),
  quality: (a, b) => text(a.quality, b.quality),
  language: (a, b) => text(a.language, b.language),
  size: (a, b) => a.size - b.size,
  age: (a, b) => a.ageMinutes - b.ageMinutes,
  peers: (a, b) => (a.seeders ?? -1) - (b.seeders ?? -1),
  score: (a, b) => a.score - b.score,
};

export function sortReleases(rows: ReleaseRow[], key: ReleaseSort, direction: 'asc' | 'desc'): ReleaseRow[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => sign * compare[key](a, b));
}

function targetPayload(target: ReleaseTarget) {
  if (target.kind === 'episode') return { episodeId: target.id };
  if (target.kind === 'season') return { seriesId: target.seriesId, seasonNumber: target.season };
  return { movieId: target.id };
}

export const grabCall = (instance: string, row: ReleaseRow, target: ReleaseTarget): Call => ({
  method: 'POST',
  path: `${base(instance)}/release`,
  body: { guid: row.guid, indexerId: row.indexerId, ...targetPayload(target) },
});

export type ReleaseFilter = {
  text: string;
  hideRejected: boolean;
  pack: boolean | null;
  quality: string;
  indexer: string;
  protocol: string;
  language: string;
  minGB: number | null;
  maxGB: number | null;
};

export const noFilter: ReleaseFilter = { text: '', hideRejected: false, pack: null, quality: '', indexer: '', protocol: '', language: '', minGB: null, maxGB: null };

const GB = 1024 ** 3;
const languagesOf = (r: ReleaseRow) => r.language.split(', ').filter(Boolean);

export function filterActive(f: ReleaseFilter): boolean {
  return f.hideRejected || f.pack !== null || !!(f.text || f.quality || f.indexer || f.protocol || f.language) || f.minGB !== null || f.maxGB !== null;
}

export function filterReleases(rows: ReleaseRow[], f: ReleaseFilter): ReleaseRow[] {
  const words = f.text.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (f.hideRejected && r.rejected) return false;
    if (f.pack !== null && r.pack !== f.pack) return false;
    if (f.quality && r.quality !== f.quality) return false;
    if (f.indexer && r.indexer !== f.indexer) return false;
    if (f.protocol && r.protocol !== f.protocol) return false;
    if (f.language && !languagesOf(r).includes(f.language)) return false;
    if (f.minGB !== null && r.size < f.minGB * GB) return false;
    if (f.maxGB !== null && r.size > f.maxGB * GB) return false;
    const hay = `${r.title} ${r.indexer} ${r.quality} ${r.language} ${r.group}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

const distinct = (values: string[]) => [...new Set(values.filter(Boolean))].sort(text);

export function releaseChoices(rows: ReleaseRow[]) {
  return {
    quality: distinct(rows.map((r) => r.quality)),
    indexer: distinct(rows.map((r) => r.indexer)),
    protocol: distinct(rows.map((r) => r.protocol)),
    language: distinct(rows.flatMap(languagesOf)),
  };
}
