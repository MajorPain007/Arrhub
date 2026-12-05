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

const code = (season: number, episode: number): string => `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`;

const row = (label: string, value: string | undefined) => ({ label, value: value ?? '' });

export function parseRows(type: 'sonarr' | 'radarr', raw: SonarrParse & RadarrParse): { label: string; value: string }[] {
  const rows = type === 'sonarr' ? sonarrRows(raw) : radarrRows(raw);
  return rows.filter((r) => r.value);
}

function sonarrRows(raw: SonarrParse) {
  const info = raw.parsedEpisodeInfo;
  if (!info || (!raw.series?.title && !info.seriesTitle)) return [];
  const episodes = raw.episodes ?? [];
  const codes = episodes.length ? episodes.map((e) => code(e.seasonNumber, e.episodeNumber)) : (info.episodeNumbers ?? []).map((n) => code(info.seasonNumber ?? 0, n));
  return [
    row('Series', raw.series?.title ? withYear(raw.series.title, raw.series.year) : info.seriesTitle),
    row('Season', info.fullSeason || episodes.length ? String(info.seasonNumber ?? episodes[0]?.seasonNumber ?? '') : ''),
    row('Episodes', codes.join(', ')),
    row('Quality', info.quality?.quality?.name),
    row('Release Group', info.releaseGroup),
    row('Languages', (info.languages ?? []).map((l) => l.name).filter(Boolean).join(', ')),
    row('Full Season', info.fullSeason ? 'Yes' : ''),
    row('Special', info.special ? 'Yes' : ''),
  ];
}

function radarrRows(raw: RadarrParse) {
  const info = raw.parsedMovieInfo ?? {};
  const movie = raw.movie?.title ? raw.movie : { title: info.movieTitles?.[0], year: info.year };
  return [
    row('Movie', withYear(movie.title, movie.year)),
    row('Quality', info.quality?.quality?.name),
    row('Release Group', info.releaseGroup),
    row('Languages', (info.languages ?? []).map((l) => l.name).filter(Boolean).join(', ')),
  ];
}
