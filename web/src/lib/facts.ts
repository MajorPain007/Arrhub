import { pendingStates, type QueueItem } from './activity.ts';
import { numberText } from './format.ts';
import { has, t } from './i18n.ts';
import { safeLink } from './url.ts';
import type { ArrType } from './wanted.ts';

export type Download = { status: string; progress: number };
type Queued = Pick<QueueItem, 'instance' | 'seriesId' | 'movieId' | 'episodes' | 'status' | 'progress'>;

export function runtimeText(minutes?: number): string {
  if (!minutes) return '';
  if (minutes < 60) return t('lib.minutes', { count: minutes });
  return t('lib.hours', { h: Math.floor(minutes / 60), m: minutes % 60 });
}

const percent = (value?: number) => (value ? `${Math.round(value * 10)}%` : '');

export const seriesRating = (r?: { value?: number }): string => percent(r?.value);

type Rating = { value?: number; votes?: number };

export function movieRatings(r?: Record<string, Rating | undefined>): { name: string; text: string; votes?: number }[] {
  const rt = r?.rottenTomatoes?.value;
  return [
    { name: 'TMDb', text: percent(r?.tmdb?.value), votes: r?.tmdb?.votes },
    { name: 'IMDb', text: r?.imdb?.value ? numberText(r.imdb.value) : '', votes: r?.imdb?.votes },
    { name: 'RT', text: rt ? `${Math.round(rt)}%` : '' },
    { name: 'Trakt', text: percent(r?.trakt?.value), votes: r?.trakt?.votes },
  ].filter((x) => x.text);
}

export function yearSpan(item: { year?: number; ended?: boolean; lastAired?: string }): string {
  if (!item.year) return '';
  if (!item.ended) return `${item.year}-`;
  const last = item.lastAired ? new Date(item.lastAired).getUTCFullYear() : item.year;
  return last > item.year ? `${item.year}-${last}` : String(item.year);
}

const imdbId = new RegExp('^tt[0-9]+$');
const videoId = new RegExp('^[\\w-]{6,20}$');

type LinkSource = { tvdbId?: number; imdbId?: string; tvMazeId?: number; tmdbId?: number; website?: string; youTubeTrailerId?: string };

const https = (rest: string) => 'https://' + rest;

export function linksOf(type: ArrType, item: LinkSource): { name: string; url: string }[] {
  const imdb = item.imdbId && imdbId.test(item.imdbId) ? https('www.imdb.com/title/' + item.imdbId + '/') : '';
  const trailer = item.youTubeTrailerId && videoId.test(item.youTubeTrailerId) ? https('www.youtube.com/watch?v=' + item.youTubeTrailerId) : '';
  const site = item.website ? (safeLink(item.website) ?? '') : '';
  const all =
    type === 'sonarr'
      ? [
          { name: 'TheTVDB', url: item.tvdbId ? https('thetvdb.com/?tab=series&id=' + item.tvdbId) : '' },
          { name: 'IMDb', url: imdb },
          { name: 'Trakt', url: item.tvdbId ? https('trakt.tv/search/tvdb/' + item.tvdbId + '?id_type=show') : '' },
          { name: 'TVMaze', url: item.tvMazeId ? https('www.tvmaze.com/shows/' + item.tvMazeId) : '' },
        ]
      : [
          { name: 'TMDb', url: item.tmdbId ? https('www.themoviedb.org/movie/' + item.tmdbId) : '' },
          { name: 'IMDb', url: imdb },
          { name: 'Trakt', url: item.tmdbId ? https('trakt.tv/search/tmdb/' + item.tmdbId + '?id_type=movie') : '' },
          { name: t('lib.trailer'), url: trailer },
          { name: t('lib.website'), url: site },
        ];
  return all.filter((l) => l.url);
}

export const personLink = (tmdbId: number): { name: string; url: string } => ({ name: 'TMDb', url: https('www.themoviedb.org/person/' + tmdbId) });

export function downloadsOf(items: Queued[], instance: string, seriesId: number): Map<string, Download> {
  const out = new Map<string, Download>();
  for (const q of items) {
    if (q.instance !== instance || q.seriesId !== seriesId) continue;
    for (const code of q.episodes ?? []) out.set(code, { status: q.status, progress: q.progress });
  }
  return out;
}

export function movieDownload(items: Queued[], instance: string, movieId: number): Download | null {
  const q = items.find((i) => i.instance === instance && i.movieId === movieId);
  return q ? { status: q.status, progress: q.progress } : null;
}

export function downloadLabel(d: Download): string {
  const s = d.status.toLowerCase();
  if (pendingStates.includes(s)) return t('lib.dl.pending');
  const own = `lib.dl.${s}`;
  return has(own) ? t(own) : t('calendar.status.downloading');
}

export function statusText(raw: string): string {
  const own = `lib.dl.${raw.toLowerCase()}`;
  return pendingStates.includes(raw.toLowerCase()) ? t('lib.dl.pending') : has(own) ? t(own) : raw;
}

export const capital = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : '');

export function stateText(value: string): string {
  const own = `lib.state.${value}`;
  return has(own) ? t(own) : value;
}
