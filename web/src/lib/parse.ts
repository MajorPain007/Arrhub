import { t, type Key } from './i18n.ts';
import { episodeCode } from './wanted.ts';

type Quality = { quality?: { name?: string } };
type Named = { name?: string };

type SonarrParse = {
  parsedEpisodeInfo?: { seriesTitle?: string; seasonNumber?: number; episodeNumbers?: number[]; quality?: Quality; releaseGroup?: string; languages?: Named[]; fullSeason?: boolean; special?: boolean } | null;
  series?: { title?: string; year?: number } | null;
  episodes?: { seasonNumber: number; episodeNumber: number }[] | null;
};

type RadarrParse = {
  parsedMovieInfo?: { movieTitles?: string[]; year?: number; quality?: Quality; releaseGroup?: string; languages?: Named[] } | null;
  movie?: { title?: string; year?: number } | null;
};

export const parseUrl = (instance: string, title: string): string => `/api/i/${encodeURIComponent(instance)}/api/v3/parse?title=${encodeURIComponent(title)}`;

const withYear = (title?: string, year?: number): string => (title ? (year ? `${title} (${year})` : title) : '');

const row = (label: Key, value: string | undefined) => ({ label: t(label), value: value ?? '' });

export function parseRows(type: 'sonarr' | 'radarr', raw: SonarrParse & RadarrParse): { label: string; value: string }[] {
  const rows = type === 'sonarr' ? sonarrRows(raw) : radarrRows(raw);
  return rows.filter((r) => r.value);
}

function sonarrRows(raw: SonarrParse) {
  const info = raw.parsedEpisodeInfo;
  if (!info || (!raw.series?.title && !info.seriesTitle)) return [];
  const episodes = raw.episodes ?? [];
  const codes = episodes.length ? episodes.map((e) => episodeCode(e.seasonNumber, e.episodeNumber)) : (info.episodeNumbers ?? []).map((n) => episodeCode(info.seasonNumber ?? 0, n));
  return [
    row('act.col.series', raw.series?.title ? withYear(raw.series.title, raw.series.year) : info.seriesTitle),
    row('lib.season', info.fullSeason || episodes.length ? String(info.seasonNumber ?? episodes[0]?.seasonNumber ?? '') : ''),
    row('overview.episodes', codes.join(', ')),
    row('act.col.quality', info.quality?.quality?.name),
    row('act.col.group', info.releaseGroup),
    row('act.col.languages', (info.languages ?? []).map((l) => l.name).filter(Boolean).join(', ')),
    row('lib.fullSeason', info.fullSeason ? t('lib.yes') : ''),
    row('calendar.special', info.special ? t('lib.yes') : ''),
  ];
}

function radarrRows(raw: RadarrParse) {
  const info = raw.parsedMovieInfo ?? {};
  const movie = raw.movie?.title ? raw.movie : { title: info.movieTitles?.[0], year: info.year };
  return [
    row('act.col.movie', withYear(movie.title, movie.year)),
    row('act.col.quality', info.quality?.quality?.name),
    row('act.col.group', info.releaseGroup),
    row('act.col.languages', (info.languages ?? []).map((l) => l.name).filter(Boolean).join(', ')),
  ];
}
