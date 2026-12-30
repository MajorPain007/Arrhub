import { messageOf, request } from './api.ts';
import { coverUrl } from './detail.ts';
import { statusText } from './facts.ts';
import { dateText, sizeText } from './format.ts';
import { t, type Key } from './i18n.ts';
import { known } from './pick.ts';
import type { AppRoute } from './router.ts';

export type QueueItem = {
  key: string;
  instance: string;
  type: 'sonarr' | 'radarr' | 'sabnzbd';
  title: string;
  release?: string;
  episodes?: string[];
  queueIds?: number[];
  seriesId?: number;
  episodeId?: number;
  movieId?: number;
  posterVersion?: string;
  downloadId?: string;
  quality?: string;
  size: number;
  left: number;
  progress: number;
  timeLeft: number;
  status: string;
  state?: string;
  trackedStatus?: string;
  warnings: string[];
  episodeTitles?: string[];
  languages?: string[];
  formats?: string[];
  score?: number;
  protocol?: string;
  indexer?: string;
  client?: string;
  outputPath?: string;
  added?: string;
  canChangeCategory?: boolean;
  sab?: { instance: string; nzoId: string; category: string; priority: string; status: string };
};

export type Downloader = { instance: string; paused: boolean; speed: number; speedLimit: number; speedLimitPercent: number };

export type Queue = { items: QueueItem[]; downloaders: Downloader[]; errors: { instance: string; error: string }[] };

export type HistoryItem = {
  key: string;
  instance: string;
  type: 'sonarr' | 'radarr' | 'sabnzbd';
  event: string;
  title: string;
  release?: string;
  episode?: string;
  quality?: string;
  time: string;
  seriesId?: number;
  episodeId?: number;
  movieId?: number;
  historyId?: number;
  nzoId?: string;
  category?: string;
  message?: string;
  episodeTitle?: string;
  languages?: string[];
  formats?: string[];
  score?: number;
  client?: string;
  indexer?: string;
  group?: string;
  ageMinutes?: number;
  published?: string;
  downloadUrl?: string;
  infoUrl?: string;
  source?: string;
  destination?: string;
  reason?: string;
};

export type History = {
  items: HistoryItem[];
  page: number;
  pageSize: number;
  total: number;
  truncated: boolean;
  errors: { instance: string; error: string }[];
};

export const historyEvents = ['grabbed', 'imported', 'failed', 'deleted', 'renamed', 'ignored', 'completed', 'other'];

export const eventLabel = (ev: string) => (historyEvents.includes(ev) ? t(`hist.event.${ev}` as 'hist.event.other') : ev);

const field = (key: string, text: Key) => ({
  key,
  get label() {
    return t(text);
  },
});

export const historyFields = [
  field('episodeTitle', 'act.col.episodeTitle'),
  field('languages', 'act.col.languages'),
  field('quality', 'act.col.quality'),
  field('formats', 'act.col.customFormats'),
  field('score', 'act.col.score'),
  field('client', 'act.col.client'),
  field('indexer', 'act.col.indexer'),
  field('group', 'act.col.group'),
  field('release', 'act.col.sourceTitle'),
  field('category', 'act.col.category'),
];

export const historyFieldsKey = 'arrhub.history.fields';

export const defaultHistoryFields = (): string[] => ['episodeTitle', 'quality', 'formats'];

export function storedHistoryFields(raw: string | null): string[] {
  const list = known(historyFields.map((f) => f.key), raw, defaultHistoryFields());
  return historyFields.map((f) => f.key).filter((k) => list.includes(k));
}

const signed = (n = 0): string => (n > 0 ? `+${n}` : String(n));

export function historyFieldText(item: HistoryItem, key: string): string {
  switch (key) {
    case 'languages':
    case 'formats':
      return (item[key] ?? []).join(', ');
    case 'score':
      return item.type === 'sabnzbd' ? '' : signed(item.score);
    case 'release':
      return item.release ?? '';
    case 'category':
      return item.category ?? '';
    case 'quality':
    case 'episodeTitle':
    case 'client':
    case 'indexer':
    case 'group':
      return item[key] ?? '';
    default:
      return '';
  }
}

export function ageText(minutes: number): string {
  if (minutes < 60) return t('act.age.minutes', { count: minutes });
  if (minutes < 1440) return t('act.age.hours', { count: Math.floor(minutes / 60) });
  return t('act.age.days', { count: Math.floor(minutes / 1440) });
}

export function historyDetails(item: HistoryItem): { label: string; value: string }[] {
  const rows: [string, string | undefined][] = [
    [t('act.col.indexer'), item.indexer],
    [t('act.col.group'), item.group],
    [t('act.col.age'), item.ageMinutes && item.ageMinutes > 0 ? ageText(item.ageMinutes) : ''],
    [t('act.col.published'), item.published],
    [t('act.col.client'), item.client],
    [t('act.col.downloadUrl'), item.downloadUrl],
    [t('act.col.infoUrl'), item.infoUrl],
    [t('act.col.source'), item.source],
    [t('act.col.destination'), item.destination],
    [t('act.col.reason'), item.reason],
    [t('act.col.message'), item.message],
  ];
  return rows.filter((r): r is [string, string] => !!r[1]).map(([label, value]) => ({ label, value }));
}

export const hasDetails = (item: HistoryItem): boolean => historyDetails(item).length > 0;

export function historyUrl(page: number, instance: string, event: string, fresh = false, archive = false, sort?: { sort: string; ascending: boolean }): string {
  const q = new URLSearchParams({ page: String(page) });
  if (instance) q.set('instance', instance);
  if (event) q.set('type', event);
  if (fresh) q.set('fresh', '1');
  if (archive) q.set('archive', '1');
  if (sort) q.set('sort', sort.sort);
  if (sort) q.set('order', sort.ascending ? 'ascending' : 'descending');
  return `/api/activity/history?${q}`;
}

export const archiveShown = (archivedFor: string, only: string | undefined): boolean => !!only && archivedFor === only;

export function historyPages(h: History): number {
  return Math.max(1, Math.ceil(h.total / h.pageSize));
}

export const queueInterval = 4000;

type Covered = { instance: string; seriesId?: number; movieId?: number; posterVersion?: string };

export function posterUrl(item: Covered): string {
  const id = item.seriesId || item.movieId;
  return id ? coverUrl(item.instance, id, 'poster-250.jpg', item.posterVersion) : '';
}

export function shelfPosterUrl(item: Covered): string {
  const id = item.seriesId || item.movieId;
  return id ? coverUrl(item.instance, id, 'poster-500.jpg', item.posterVersion) : '';
}

export type Call = { method: string; path: string; body?: unknown; risky?: boolean };

const priority = (value: number, key: 'force' | 'high' | 'normal' | 'low') => ({
  value,
  key,
  get label() {
    return t(`act.priority.${key}`);
  },
});

export const priorities = [priority(2, 'force'), priority(1, 'high'), priority(0, 'normal'), priority(-1, 'low')];

const pair = (k: string, v: string) => `${k}=${encodeURIComponent(v)}`;

export function sabCall(instance: string, params: [string, string][]): Call {
  return { method: 'GET', path: `/api/i/${encodeURIComponent(instance)}/api?output=json&${params.map(([k, v]) => pair(k, v)).join('&')}` };
}

export type RemovalMethod = 'removeFromClient' | 'changeCategory' | 'ignore';
export type BlocklistMode = 'none' | 'search' | 'only';

function byInstance(items: QueueItem[]): [string, number[]][] {
  const groups = new Map<string, number[]>();
  for (const i of items) if (i.queueIds?.length) groups.set(i.instance, [...(groups.get(i.instance) ?? []), ...i.queueIds]);
  return [...groups];
}

const queuePath = (instance: string) => `/api/i/${encodeURIComponent(instance)}/api/v3/queue/`;

export function removeCalls(items: QueueItem[], method: RemovalMethod, blocklist: BlocklistMode): Call[] {
  const query = `?removeFromClient=${method === 'removeFromClient'}&blocklist=${blocklist !== 'none'}&skipRedownload=${blocklist === 'only'}&changeCategory=${method === 'changeCategory'}`;
  return byInstance(items).map(([instance, ids]) => (ids.length === 1 ? { method: 'DELETE', path: `${queuePath(instance)}${ids[0]}${query}` } : { method: 'DELETE', path: `${queuePath(instance)}bulk${query}`, body: { ids } }));
}

export function removeMethods(items: QueueItem[]): RemovalMethod[] {
  const arr = items.filter((i) => i.queueIds?.length);
  return arr.length > 0 && arr.every((i) => i.canChangeCategory === true) ? ['removeFromClient', 'changeCategory', 'ignore'] : ['removeFromClient', 'ignore'];
}

export const pendingStates = ['delay', 'downloadclientunavailable', 'fallback'];

export const isPending = (item: QueueItem): boolean => !!item.queueIds?.length && pendingStates.includes(item.status.toLowerCase());

export function grabCalls(items: QueueItem[]): Call[] {
  return byInstance(items.filter(isPending)).map(([instance, ids]) => (ids.length === 1 ? { method: 'POST', path: `${queuePath(instance)}grab/${ids[0]}` } : { method: 'POST', path: `${queuePath(instance)}grab/bulk`, body: { ids } }));
}

export const isUnknown = (item: QueueItem): boolean => !!item.queueIds?.length && !item.seriesId && !item.movieId;

export const visibleItems = (items: QueueItem[], showUnknown: boolean): QueueItem[] => (showUnknown ? items : items.filter((i) => !isUnknown(i)));

export const queueFields = [
  field('episodeTitle', 'act.col.episodeTitle'),
  field('languages', 'act.col.languages'),
  field('quality', 'act.col.quality'),
  field('formats', 'act.col.customFormats'),
  field('score', 'act.col.score'),
  field('protocol', 'act.col.protocol'),
  field('indexer', 'act.col.indexer'),
  field('client', 'act.col.client'),
  field('release', 'act.col.releaseTitle'),
  field('size', 'act.col.size'),
  field('status', 'act.col.status'),
  field('timeLeft', 'act.col.timeLeft'),
  field('category', 'act.col.category'),
  field('outputPath', 'act.col.outputPath'),
  field('added', 'act.col.added'),
];

export const queueFieldsKey = 'arrhub.queue.fields';
export const queueUnknownKey = 'arrhub.queue.unknown';

export const defaultQueueFields = (): string[] => ['episodeTitle', 'quality', 'formats', 'timeLeft'];

export function storedQueueFields(raw: string | null): string[] {
  const list = known(queueFields.map((f) => f.key), raw, defaultQueueFields());
  return queueFields.map((f) => f.key).filter((k) => list.includes(k));
}

export const storedShowUnknown = (raw: string | null): boolean => raw !== 'false';

export function fieldText(item: QueueItem, key: string): string {
  switch (key) {
    case 'episodeTitle':
      return (item.episodeTitles ?? []).join(', ');
    case 'languages':
      return (item.languages ?? []).join(', ');
    case 'formats':
      return (item.formats ?? []).join(', ');
    case 'quality':
      return item.quality ?? '';
    case 'score':
      return !item.queueIds?.length ? '' : item.score && item.score > 0 ? `+${item.score}` : String(item.score ?? 0);
    case 'protocol':
      return item.protocol ?? '';
    case 'indexer':
      return item.indexer ?? '';
    case 'client':
      return item.client ?? '';
    case 'outputPath':
      return item.outputPath ?? '';
    case 'release':
      return item.release ?? '';
    case 'size':
      return t('act.sizeOf', { done: sizeText(item.size - item.left), size: sizeText(item.size) });
    case 'status':
      return statusText(item.sab?.status ?? item.status);
    case 'timeLeft':
      return item.timeLeft > 0 ? duration(item.timeLeft) : '';
    case 'category':
      return item.sab?.category ?? '';
    case 'added':
      return item.added ? dateText(item.added) : '';
    default:
      return '';
  }
}

export function sabItem(instance: string, nzoId: string, action: 'pause' | 'resume'): Call {
  return sabCall(instance, [['mode', 'queue'], ['name', action], ['value', nzoId]]);
}

export function sabPriority(instance: string, nzoId: string, priority: number): Call {
  return sabCall(instance, [['mode', 'queue'], ['name', 'priority'], ['value', nzoId], ['value2', String(priority)]]);
}

export function sabDelete(instance: string, nzoId: string, deleteFiles: boolean): Call {
  return sabCall(instance, [['mode', 'queue'], ['name', 'delete'], ['value', nzoId], ['del_files', deleteFiles ? '1' : '0']]);
}

export function sabRetry(instance: string, nzoId: string): Call {
  return sabCall(instance, [['mode', 'retry'], ['value', nzoId]]);
}

const archived = (permanent: boolean): [string, string] => ['archive', permanent ? '0' : '1'];

export const sabHistoryDelete = (instance: string, ids: string[], permanent: boolean): Call =>
  sabCall(instance, [['mode', 'history'], ['name', 'delete'], ['value', ids.join(',')], archived(permanent), ['del_files', '0']]);

export const sabPurge = (instance: string, what: 'failed' | 'completed', deleteFiles: boolean, permanent: boolean): Call =>
  sabCall(instance, [['mode', 'history'], ['name', 'delete'], ['value', what], archived(permanent), ['del_files', what === 'failed' && deleteFiles ? '1' : '0']]);

export const sabRetryAll = (instance: string): Call => sabCall(instance, [['mode', 'retry_all']]);

export const sabMarkCompleted = (instance: string, ids: string[]): Call => sabCall(instance, [['mode', 'history'], ['name', 'mark_as_completed'], ['value', ids.join(',')]]);

export function markFailed(instance: string, historyId: number): Call {
  return { method: 'POST', path: `/api/i/${encodeURIComponent(instance)}/api/v3/history/failed/${historyId}` };
}

export function sabAll(instance: string, action: 'pause' | 'resume'): Call {
  return sabCall(instance, [['mode', action]]);
}

export function sabSpeedLimit(instance: string, value: number, unit: '%' | 'KB/s'): Call {
  return sabCall(instance, [['mode', 'config'], ['name', 'speedlimit'], ['value', unit === 'KB/s' && value > 0 ? `${value}K` : String(value)]]);
}

export function sabCategories(instance: string): Call {
  return sabCall(instance, [['mode', 'get_cats']]);
}

export function sabChangeCategory(instance: string, nzoId: string, category: string): Call {
  return sabCall(instance, [['mode', 'change_cat'], ['value', nzoId], ['value2', category]]);
}

export const sabControls = (i: QueueItem, inSab: boolean): boolean => i.sab !== undefined && (i.type === 'sabnzbd' || inSab);

export function arrOwned(items: QueueItem[]): QueueItem[] {
  return items.filter((i) => i.queueIds?.length);
}

type Titled = { instance: string; type: QueueItem['type']; seriesId?: number; movieId?: number; episodeId?: number };

export function itemRoute(i: Titled): AppRoute | null {
  const item = i.type === 'sonarr' ? i.seriesId : i.type === 'radarr' ? i.movieId : undefined;
  return item ? { page: 'app', id: i.instance, area: 'library', item } : null;
}

export function episodeRoute(i: Titled): AppRoute | null {
  const route = i.type === 'sonarr' && i.episodeId ? itemRoute(i) : null;
  return route && { ...route, episode: i.episodeId };
}

function queueValue(i: QueueItem, key: string): string | number {
  switch (key) {
    case 'state':
      return ['ok', 'warning', 'error'].indexOf(i.trackedStatus ?? '');
    case 'title':
      return i.title;
    case 'episode':
      return i.episodes?.[0] ?? '';
    case 'timeLeft':
      return i.timeLeft || Infinity;
    case 'size':
    case 'progress':
      return i[key];
    case 'score':
      return i.score ?? 0;
    case 'added':
      return i.added ?? '';
    default:
      return fieldText(i, key);
  }
}

export function sortQueue(items: QueueItem[], key: string, ascending: boolean): QueueItem[] {
  if (!key) return items;
  const by = (a: string | number, b: string | number) => (typeof a === 'string' ? a.localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }) : a < Number(b) ? -1 : a > Number(b) ? 1 : 0);
  return [...items].sort((a, b) => by(queueValue(a, key), queueValue(b, key)) * (ascending ? 1 : -1));
}

export function selectedOf(items: QueueItem[], selected: Record<string, boolean>, instance: string): QueueItem[] {
  return items.filter((i) => i.sab?.instance === instance && selected[i.key]);
}


type MoveFailure = { item: QueueItem; error: string };

export function moveProblem(loading: boolean, loadError: string, category: string): string {
  if (loading) return t('act.move.loading');
  if (category) return '';
  return loadError ? t('act.move.retry') : t('act.move.none');
}

export async function moveAll(items: QueueItem[], category: string, run: (call: Call) => Promise<void> = send): Promise<MoveFailure[]> {
  const failed: MoveFailure[] = [];
  for (const i of items) {
    try {
      await run(sabChangeCategory(i.sab!.instance, i.sab!.nzoId, category));
    } catch (e) {
      failed.push({ item: i, error: messageOf(e) });
    }
  }
  return failed;
}

export async function send(call: Call): Promise<void> {
  const answer = await request<{ status?: boolean; error?: string; position?: number } | string>(call.method, call.path, call.body);
  if (typeof answer !== 'object' || !answer) return;
  if (answer.status === false) throw new Error(answer.error || t('act.sab.refused'));
  if (answer.position === -1) throw new Error(t('act.sab.gone'));
}

export function rate(bytesPerSecond: number): string {
  return `${sizeText(bytesPerSecond)}/s`;
}

export function duration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min`;
  return `${seconds} s`;
}

export function limitText(d: Downloader): string {
  if (!d.speedLimit) return t('act.noLimit');
  return d.speedLimitPercent > 0 && d.speedLimitPercent < 100 ? `${d.speedLimitPercent} % (${rate(d.speedLimit)})` : rate(d.speedLimit);
}

export function isRunning(item: QueueItem): boolean {
  return (item.sab?.status ?? item.status).toLowerCase() === 'downloading';
}

const unfinished = ['failed', 'failedpending', 'importblocked'];

export function finishedDownloads(prev: Queue | null, next: Queue, removed: ReadonlySet<string> = new Set()): QueueItem[] {
  if (!prev) return [];
  const kept = new Set(next.items.map((i) => i.key));
  const unreachable = new Set(next.errors.map((e) => e.instance));
  return prev.items.filter((i) => !kept.has(i.key) && !removed.has(i.key) && i.progress >= 100 && !unfinished.includes((i.state ?? '').toLowerCase()) && !unfinished.includes(i.status.toLowerCase()) && !unreachable.has(i.instance) && !(i.sab && unreachable.has(i.sab.instance)));
}

export function errorRowKey(items: QueueItem[] | undefined, key: string): string {
  return items?.some((i) => i.key === key) ? key : '';
}

export function errorOutdated(items: QueueItem[], errorKey: string): boolean {
  return errorKey !== '' && !items.some((i) => i.key === errorKey);
}

export function queueCount(q: Queue | null, id?: string): number {
  return q ? (id ? queueFor(q, id) : q).items.length : 0;
}

export const badgeCount = (q: Queue): number => q.items.filter(isRunning).length;

export function badgeText(q: Queue): string {
  const n = badgeCount(q);
  if (n === 0) return '';
  const speed = q.downloaders.reduce((sum, d) => sum + d.speed, 0);
  return `${t('act.downloads', { count: n })} · ${rate(speed)}`;
}

export const purgeDefaults = () => ({ what: 'failed' as 'failed' | 'completed', deleteFiles: false, permanent: false });

export const removeDefaults = () => ({ method: 'removeFromClient' as RemovalMethod, blocklist: 'none' as BlocklistMode, deleteFiles: false });

export function queueFor(q: Queue, id: string): Queue {
  const mine = (x: { instance: string }) => x.instance === id;
  return { items: q.items.filter((i) => mine(i) || (i.sab !== undefined && mine(i.sab))), downloaders: q.downloaders.filter(mine), errors: q.errors.filter(mine) };
}

const importStates = ['importPending', 'importBlocked', 'failedPending'];

export const needsImport = (item: QueueItem): boolean =>
  item.type !== 'sabnzbd' && (importStates.includes(item.state ?? '') || item.trackedStatus === 'warning' || item.trackedStatus === 'error');

export const canImport = (item: QueueItem): boolean => item.type !== 'sabnzbd' && (item.state === 'importPending' || item.state === 'importBlocked');

export const attentionCount = (items: QueueItem[]): number => items.filter(needsImport).length;

export const shownItems = (items: QueueItem[], onlyAttention: boolean): QueueItem[] => (onlyAttention ? items.filter(needsImport) : items);
