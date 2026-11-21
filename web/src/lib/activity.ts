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

export type Downloader = { instance: string; paused: boolean; speed: number; speedLimit: number };

export type Queue = { items: QueueItem[]; downloaders: Downloader[]; errors: { instance: string; error: string }[] };

export const queueInterval = 4000;

export function posterUrl(item: QueueItem): string {
  const id = item.seriesId || item.movieId;
  return id ? `/api/i/${encodeURIComponent(item.instance)}/MediaCover/${id}/poster-250.jpg` : '';
}
