import type { LibItem } from './library.ts';

export type StatusKind = 'complete' | 'running' | 'missing' | 'unmonitored' | 'downloading';

export function statusBar(type: 'sonarr' | 'radarr', item: LibItem, downloading = false): { kind: StatusKind; pct: number } {
  const bar = plain(type, item);
  return downloading ? { ...bar, kind: 'downloading' } : bar;
}

function plain(type: 'sonarr' | 'radarr', item: LibItem): { kind: StatusKind; pct: number } {
  if (type === 'radarr') {
    const pct = item.files > 0 ? 100 : 0;
    if (!item.monitored) return { kind: 'unmonitored', pct };
    if (item.files > 0) return { kind: 'complete', pct };
    return { kind: item.missing ? 'missing' : 'running', pct };
  }
  const pct = item.episodes > 0 ? Math.round((item.files / item.episodes) * 100) : 0;
  if (!item.monitored) return { kind: 'unmonitored', pct };
  if (item.episodes === 0) return { kind: 'running', pct };
  if (item.files < item.episodes) return { kind: 'missing', pct };
  return { kind: item.status === 'continuing' ? 'running' : 'complete', pct };
}
