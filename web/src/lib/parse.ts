import { t, type Key } from './i18n.ts';

type Named = { name?: string };
type Quality = { quality?: Named; revision?: { version?: number; real?: number; isRepack?: boolean } };

type Info = {
  releaseTitle?: string;
  seriesTitle?: string;
  seriesTitleInfo?: { year?: number; allTitles?: string[] };
  movieTitle?: string;
  movieTitles?: string[];
  year?: number;
  edition?: string;
  releaseGroup?: string;
  releaseHash?: string;
  tmdbId?: number;
  imdbId?: string;
  seasonNumber?: number;
  episodeNumbers?: number[];
  absoluteEpisodeNumbers?: number[];
  special?: boolean;
  fullSeason?: boolean;
  isMultiSeason?: boolean;
  isPartialSeason?: boolean;
  isDaily?: boolean;
  airDate?: string;
  quality?: Quality;
  languages?: Named[];
};

export type Parsed = {
  parsedEpisodeInfo?: Info | null;
  parsedMovieInfo?: Info | null;
  series?: { title?: string; seriesType?: string } | null;
  movie?: { title?: string; year?: number; originalLanguage?: Named } | null;
  episodes?: { seasonNumber: number; episodeNumber: number; absoluteEpisodeNumber?: number; title?: string }[] | null;
  languages?: Named[] | null;
  customFormats?: Named[] | null;
  customFormatScore?: number;
};

export type Section = { legend: string; rows: { label: string; value: string }[] };

export const parseUrl = (instance: string, title: string): string => `/api/i/${encodeURIComponent(instance)}/api/v3/parse?title=${encodeURIComponent(title)}`;

const row = (label: Key, value: string | number | undefined | null) => ({ label: t(label), value: value ? String(value) : '-' });
const yes = (on: unknown) => (on ? t('parse.true') : '');
const either = (on: unknown) => t(on ? 'parse.true' : 'parse.false');
const names = (list?: Named[] | null) => (list ?? []).map((x) => x.name).join(', ');

export function parseSections(type: 'sonarr' | 'radarr', raw: Parsed): Section[] {
  const info = type === 'sonarr' ? raw.parsedEpisodeInfo : raw.parsedMovieInfo;
  if (!info) return [];
  const revision = info.quality?.revision ?? {};
  const version = (revision.version ?? 1) > 1 ? revision.version : 0;
  return [
    { legend: t('parse.release'), rows: [row('parse.releaseTitle', info.releaseTitle), ...(type === 'sonarr' ? seriesRows(info) : movieRows(info)), row('act.col.group', info.releaseGroup), row('parse.hash', info.releaseHash), ...(info.tmdbId ? [row('parse.tmdb', info.tmdbId)] : []), ...(info.imdbId ? [row('parse.imdb', info.imdbId)] : [])] },
    ...(type === 'sonarr' ? [{ legend: t('parse.episodeInfo'), rows: episodeRows(info) }] : []),
    { legend: t('act.col.quality'), rows: [row('act.col.quality', info.quality?.quality?.name), row('parse.proper', yes(version && !revision.isRepack)), row('parse.repack', yes(revision.isRepack)), row('parse.version', version), row('parse.real', yes(revision.real))] },
    { legend: t('act.col.languages'), rows: [row('act.col.languages', names(raw.languages ?? info.languages))] },
    { legend: t('rec.details'), rows: [...(type === 'sonarr' ? seriesMatch(raw) : movieMatch(raw)), row('section.customformat', names(raw.customFormats)), { label: t('episode.score'), value: String(raw.customFormatScore ?? 0) }] },
  ];
}

const seriesRows = (info: Info) => [row('parse.seriesTitle', info.seriesTitle), row('rec.year', info.seriesTitleInfo?.year), row('parse.allTitles', info.seriesTitleInfo?.allTitles?.join(', '))];

const movieRows = (info: Info) => [row('parse.movieTitle', info.movieTitle ?? info.movieTitles?.[0]), row('rec.year', info.year), row('parse.edition', info.edition), row('parse.allTitles', info.movieTitles?.join(', '))];

const episodeRows = (info: Info) => [
  { label: t('parse.season'), value: !info.seasonNumber && info.absoluteEpisodeNumbers?.length ? '-' : String(info.seasonNumber ?? 0) },
  row('parse.episodes', info.episodeNumbers?.join(', ')),
  row('parse.absolute', info.absoluteEpisodeNumbers?.join(', ')),
  row('parse.daily', either(info.isDaily)),
  row('parse.airDate', info.airDate),
  row('parse.special', either(info.special)),
  row('parse.fullSeason', either(info.fullSeason)),
  row('parse.multiSeason', either(info.isMultiSeason)),
  row('parse.partialSeason', either(info.isPartialSeason)),
];

const seriesMatch = ({ series, episodes }: Parsed) => [
  row('parse.toSeries', series?.title),
  { label: t('parse.toSeason'), value: episodes?.length ? String(episodes[0].seasonNumber) : '-' },
  row('parse.toEpisodes', episodes?.map((e) => `${e.episodeNumber}${series?.seriesType === 'anime' && e.absoluteEpisodeNumber ? ` (${e.absoluteEpisodeNumber})` : ''} - ${e.title ?? ''}`).join('\n')),
];

const movieMatch = ({ movie }: Parsed) => [row('parse.toMovie', movie?.title && (movie.year ? `${movie.title} (${movie.year})` : movie.title)), ...(movie?.originalLanguage ? [row('parse.originalLanguage', movie.originalLanguage.name)] : [])];
