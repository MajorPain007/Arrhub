import { request } from './api.ts';

export type QueueItem = {
  key: string;
  instance: string;
  type: 'sonarr' | 'radarr' | 'sabnzbd';
  title: string;
  release?: string;
  episodes?: string[];
  queueIds?: number[];
  seriesId?: number;
  movieId?: number;
  downloadId?: string;
  quality?: string;
  size: number;
  left: number;
  progress: number;
  timeLeft: number;
  status: string;
  state?: string;
  warnings: string[];
  sab?: { instance: string; nzoId: string; category: string; priority: string; status: string };
};

export type Downloader = { instance: string; paused: boolean; speed: number; speedLimit: number; speedLimitPercent: number };

export type Queue = { items: QueueItem[]; downloaders: Downloader[]; errors: { instance: string; error: string }[] };

export const queueInterval = 4000;

export function posterUrl(item: QueueItem): string {
  const id = item.seriesId || item.movieId;
  return id ? `/api/i/${encodeURIComponent(item.instance)}/MediaCover/${id}/poster-250.jpg` : '';
}

export type Call = { method: string; path: string; body?: unknown };

export const priorities = [
  { value: 2, label: 'Force' },
  { value: 1, label: 'High' },
  { value: 0, label: 'Normal' },
  { value: -1, label: 'Low' },
];

const pair = (k: string, v: string) => `${k}=${encodeURIComponent(v)}`;

function sabCall(instance: string, params: [string, string][]): Call {
  return { method: 'GET', path: `/api/i/${encodeURIComponent(instance)}/api?output=json&${params.map(([k, v]) => pair(k, v)).join('&')}` };
}

export function removeArr(item: QueueItem, removeFromClient: boolean, blocklist: boolean): Call {
  const ids = item.queueIds ?? [];
  const base = `/api/i/${encodeURIComponent(item.instance)}/api/v3/queue/`;
  const query = `?removeFromClient=${removeFromClient}&blocklist=${blocklist}`;
  if (ids.length === 1) return { method: 'DELETE', path: `${base}${ids[0]}${query}` };
  return { method: 'DELETE', path: `${base}bulk${query}`, body: { ids } };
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

export function sabAll(instance: string, action: 'pause' | 'resume'): Call {
  return sabCall(instance, [['mode', action]]);
}

export function sabSpeedLimit(instance: string, value: number, unit: '%' | 'KB/s'): Call {
  return sabCall(instance, [['mode', 'config'], ['name', 'speedlimit'], ['value', unit === 'KB/s' && value > 0 ? `${value}K` : String(value)]]);
}

export async function send(call: Call): Promise<void> {
  const answer = await request<{ status?: boolean; error?: string; position?: number } | string>(call.method, call.path, call.body);
  if (typeof answer !== 'object' || !answer) return;
  if (answer.status === false) throw new Error(answer.error || 'SABnzbd refused the action');
  if (answer.position === -1) throw new Error('SABnzbd does not know this download any more');
}

export function size(bytes: number): string {
  if (bytes >= 1 << 30) return `${(bytes / (1 << 30)).toFixed(1)} GB`;
  if (bytes >= 1 << 20) return `${(bytes / (1 << 20)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function rate(bytesPerSecond: number): string {
  return `${size(bytesPerSecond)}/s`;
}

export function duration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min`;
  return `${seconds} s`;
}

export function limitText(d: Downloader): string {
  if (!d.speedLimit) return 'No limit';
  return d.speedLimitPercent > 0 && d.speedLimitPercent < 100 ? `${d.speedLimitPercent} % (${rate(d.speedLimit)})` : rate(d.speedLimit);
}
