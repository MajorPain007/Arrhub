import { size, type Call } from './activity.ts';
import { coverUrl } from './detail.ts';
import { command, type ArrType } from './wanted.ts';

export type LibItem = {
  id: number;
  title: string;
  year: number;
  status: string;
  monitored: boolean;
  added: string;
  size: number;
  profileId: number;
  tagIds: number[];
  missing: boolean;
  info: string;
  episodes: number;
  files: number;
  overview: string;
  maker: string;
  seasons: number;
  banner: boolean;
  logo: boolean;
  next: string;
};

export type Named = { id: number; name: string };
export type Tag = { id: number; label: string };

type RawItem = {
  id: number;
  title: string;
  year: number;
  status: string;
  monitored: boolean;
  added: string;
  qualityProfileId: number;
  tags: number[];
  images?: { coverType: string }[];
  nextAiring?: string;
  overview?: string;
  network?: string;
  studio?: string;
  statistics?: { sizeOnDisk?: number; episodeCount?: number; episodeFileCount?: number; seasonCount?: number };
  sizeOnDisk?: number;
  hasFile?: boolean;
  movieFile?: { quality?: { quality?: { name?: string } } };
};

export type Filter = { query: string; monitored: 'all' | 'yes' | 'no'; missing: boolean; status: string; profile: number; tag: number };
export type SortKey = 'title' | 'added' | 'year' | 'size';

export const sortOptions: { key: SortKey; label: string }[] = [
  { key: 'title', label: 'Title' },
  { key: 'added', label: 'Added' },
  { key: 'year', label: 'Year' },
  { key: 'size', label: 'Size' },
];

export const updateAllCall = (type: ArrType, instance: string): Call => command(instance, { name: type === 'sonarr' ? 'RefreshSeries' : 'RefreshMovie' });

export const rssSyncCall = (instance: string): Call => command(instance, { name: 'RssSync' });

export const noFilter: Filter = { query: '', monitored: 'all', missing: false, status: '', profile: 0, tag: 0 };

export function libraryUrls(type: ArrType, instance: string) {
  const base = `/api/i/${encodeURIComponent(instance)}/api/v3`;
  return { items: `${base}/${type === 'sonarr' ? 'series' : 'movie'}`, profiles: `${base}/qualityprofile`, tags: `${base}/tag` };
}

const dateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export const addedDate = (iso: string): string => (iso ? dateOnly.format(new Date(iso)) : '');

const overviewLimit = 400;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const hasImage = (r: RawItem, kind: string): boolean => !!r.images?.some((x) => x.coverType === kind);

export function libraryItems(type: ArrType, raw: RawItem[]): LibItem[] {
  return raw.map((r) => {
    const base = { id: r.id, title: r.title, year: r.year, status: r.status, monitored: r.monitored, added: r.added, profileId: r.qualityProfileId, tagIds: r.tags, overview: (r.overview ?? '').slice(0, overviewLimit), banner: hasImage(r, 'banner'), logo: hasImage(r, 'clearlogo'), next: r.nextAiring ?? '' };
    if (type === 'radarr') {
      return { ...base, size: r.sizeOnDisk ?? 0, episodes: 0, seasons: 0, maker: r.studio ?? '', files: r.hasFile ? 1 : 0, missing: !r.hasFile && r.status === 'released', info: r.hasFile ? (r.movieFile?.quality?.quality?.name ?? 'File') : 'Missing' };
    }
    const s = r.statistics ?? {};
    const have = s.episodeFileCount ?? 0;
    const all = s.episodeCount ?? 0;
    return { ...base, size: s.sizeOnDisk ?? 0, seasons: s.seasonCount ?? 0, maker: r.network ?? '', episodes: all, files: have, missing: have < all, info: `${have}/${all}` };
  });
}

export function filterItems(items: LibItem[], f: Filter): LibItem[] {
  const q = f.query.trim().toLowerCase();
  return items.filter(
    (i) =>
      (!q || i.title.toLowerCase().includes(q)) &&
      (f.monitored === 'all' || i.monitored === (f.monitored === 'yes')) &&
      (!f.missing || i.missing) &&
      (!f.status || i.status === f.status) &&
      (!f.profile || i.profileId === f.profile) &&
      (!f.tag || i.tagIds.includes(f.tag)),
  );
}

export function sortItems(items: LibItem[], key: SortKey, direction: 'asc' | 'desc'): LibItem[] {
  const sign = direction === 'asc' ? 1 : -1;
  const compare = (a: LibItem, b: LibItem) => {
    if (key === 'title') return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    if (key === 'added') return a.added < b.added ? -1 : a.added > b.added ? 1 : 0;
    return a[key] - b[key];
  };
  return [...items].sort((a, b) => sign * compare(a, b) || a.id - b.id);
}

export const libraryOrder = (raw: { id: number; title: string }[]): number[] => [...raw].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) || a.id - b.id).map((r) => r.id);

export const libraryStats = (items: LibItem[]) => ({
  titles: items.length,
  episodes: items.reduce((n, i) => n + i.episodes, 0),
  files: items.reduce((n, i) => n + i.files, 0),
  size: items.reduce((n, i) => n + i.size, 0),
});

export function statsText(type: ArrType, s: ReturnType<typeof libraryStats>): string {
  const files = plural(s.files, 'file');
  if (type === 'radarr') return `${plural(s.titles, 'movie')} · ${files} · ${size(s.size)}`;
  return `${s.titles} series · ${plural(s.episodes, 'episode')} · ${files} · ${size(s.size)}`;
}

export function letterOf(title: string): string {
  const letter = title.trim().normalize('NFD').charAt(0).toUpperCase();
  return letter >= 'A' && letter <= 'Z' ? letter : '#';
}

const letters = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

export const jumpTargets = (items: LibItem[]): { letter: string; id: number | null }[] =>
  letters.map((letter) => ({ letter, id: items.find((i) => letterOf(i.title) === letter)?.id ?? null }));

export function statuses(items: LibItem[]): string[] {
  return [...new Set(items.map((i) => i.status))].sort();
}

export type SearchList = { instance: string; name: string; type: ArrType; items: LibItem[] };

export async function loadLists(instances: { id: string; type: string; name: string }[], get: (url: string) => Promise<never[]>): Promise<{ lists: SearchList[]; failed: number }> {
  let failed = 0;
  const lists = await Promise.all(
    instances
      .filter((i) => i.type === 'sonarr' || i.type === 'radarr')
      .map(async (i) => {
        const type = i.type as ArrType;
        try {
          return { instance: i.id, name: i.name, type, items: libraryItems(type, await get(libraryUrls(type, i.id).items)) };
        } catch {
          failed++;
          return { instance: i.id, name: i.name, type, items: [] };
        }
      }),
  );
  return { lists, failed };
}

export type AddedStatus = 'loading' | 'ready' | 'unreachable';

export function latestHead(status: AddedStatus, latest?: string): { eyebrow: string; title: string } {
  if (latest) return { eyebrow: 'Latest addition', title: latest };
  const title = status === 'loading' ? 'Loading…' : status === 'unreachable' ? 'The libraries could not be loaded' : 'Nothing yet';
  return { eyebrow: 'Just added', title };
}

export type BulkChange = { monitored?: boolean; profile?: number; rootFolder?: string; moveFiles?: boolean; tags?: { mode: 'add' | 'remove' | 'replace'; ids: number[] } };

const editorPath = (type: ArrType, instance: string) => `/api/i/${encodeURIComponent(instance)}/api/v3/${type === 'sonarr' ? 'series' : 'movie'}/editor`;

const idsKey = (type: ArrType) => (type === 'sonarr' ? 'seriesIds' : 'movieIds');

export function bulkEditCall(type: ArrType, instance: string, ids: number[], change: BulkChange): Call {
  const body: Record<string, unknown> = { [idsKey(type)]: ids };
  if (change.monitored !== undefined) body.monitored = change.monitored;
  if (change.profile) body.qualityProfileId = change.profile;
  if (change.rootFolder) {
    body.rootFolderPath = change.rootFolder;
    body.moveFiles = change.moveFiles ?? false;
  }
  if (change.tags) {
    body.tags = change.tags.ids;
    body.applyTags = change.tags.mode;
  }
  return { method: 'PUT', path: editorPath(type, instance), body };
}

export const bulkDeleteCall = (type: ArrType, instance: string, ids: number[], exclusion: boolean): Call => ({
  method: 'DELETE',
  path: editorPath(type, instance),
  body: { [idsKey(type)]: ids, deleteFiles: false, [type === 'sonarr' ? 'addImportListExclusion' : 'addImportExclusion']: exclusion },
});

export const hasChange = (c: BulkChange): boolean => c.monitored !== undefined || !!c.profile || !!c.rootFolder || (!!c.tags && (c.tags.mode === 'replace' || c.tags.ids.length > 0));

export const bulkEditDefaults = () => ({ moveFiles: false });

export const bulkDeleteDefaults = () => ({ exclusion: false });

export const holdMs = 450;

export const tileRange = { min: 80, max: 320 };

const limitTile = (n: number): number => Math.min(tileRange.max, Math.max(tileRange.min, n));

export const clampTile = (n: number): number => Math.round(limitTile(n));

export function storedTile(raw: string | null, fallback: number): number {
  const n = Number(raw);
  return raw !== null && raw.trim() !== '' && Number.isFinite(n) ? clampTile(n) : fallback;
}

export const wheelTile = (tile: number, deltaY: number, deltaMode: number): number => limitTile(tile * Math.exp((-deltaY * (deltaMode === 1 ? 16 : 1)) / 600));

export const pinchTile = (start: number, startDistance: number, distance: number): number => limitTile((start * distance) / startDistance);

export type View = 'table' | 'grid' | 'overview' | 'fanart' | 'banner' | 'glass' | 'flip' | 'shelf';

export const views: { key: View; label: string }[] = [
  { key: 'table', label: 'Table' },
  { key: 'grid', label: 'Posters' },
  { key: 'overview', label: 'Overview' },
  { key: 'fanart', label: 'Fanart' },
  { key: 'banner', label: 'Banner' },
  { key: 'glass', label: 'Glass' },
  { key: 'flip', label: 'Flip' },
  { key: 'shelf', label: 'Shelf' },
];

export const storedView = (raw: string | null): View => views.find((v) => v.key === raw)?.key ?? 'table';

export const fanartUrl = (instance: string, id: number): string => coverUrl(instance, id, 'fanart-360.jpg');

export const bannerUrl = (instance: string, id: number): string => coverUrl(instance, id, 'banner.jpg');

export const logoUrl = (instance: string, id: number): string => coverUrl(instance, id, 'clearlogo.png');

export const blurUrl = (instance: string, id: number): string => coverUrl(instance, id, 'fanart-180.jpg');

export const nextOf = (i: LibItem): string => (i.next ? `Next episode ${addedDate(i.next)}` : '');

export function factsOf(type: ArrType, i: LibItem, profile?: string): string[] {
  const seasons = type === 'sonarr' && i.seasons ? plural(i.seasons, 'season') : '';
  return [i.maker, seasons, i.year ? String(i.year) : '', profile ?? '', i.size ? size(i.size) : ''].filter(Boolean);
}

export const progressOf = (type: ArrType, i: LibItem): string => (type === 'sonarr' ? `${i.files} of ${i.episodes} episodes` : i.info);
