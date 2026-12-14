import type { Key } from './i18n.ts';
import { dateText, dateTimeText } from './format.ts';
import { t } from './i18n.ts';

export type Scope = 'read' | 'full';

export type ApiToken = {
  id: string;
  name: string;
  scope: Scope;
  created: string;
  lastUsed?: string;
};

export const maxTokenName = 64;

export function when(iso: string | undefined): string {
  if (!iso) return t('token.never');
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? dateText(`${iso}T00:00:00`) : dateTimeText(iso);
}

export type TokenGroup = { title: Key; tokens: string[] };

const split = (s: string) => s.split(' | ');

const group = (title: Key, tokens: string): TokenGroup => ({ title, tokens: split(tokens) });

const mediaInfo = (...names: string[]) => names.map((n) => `{MediaInfo ${n}}`).join(' | ');

const sonarrTokens: TokenGroup[] = [
  group('naming.group.series', ['Title', 'CleanTitle', 'TitleYear', 'CleanTitleYear', 'TitleWithoutYear', 'CleanTitleWithoutYear', 'TitleThe', 'CleanTitleThe', 'TitleTheYear', 'CleanTitleTheYear', 'TitleTheWithoutYear', 'CleanTitleTheWithoutYear', 'TitleFirstCharacter', 'Year'].map((n) => `{Series ${n}}`).join(' | ')),
  group('naming.group.seriesId', '{ImdbId} | {TvdbId} | {TmdbId} | {TvMazeId}'),
  group('naming.group.season', '{season:0} | {season:00}'),
  group('naming.group.episode', '{episode:0} | {episode:00}'),
  group('naming.group.airDate', '{Air-Date} | {Air Date}'),
  group('naming.group.episodeTitle', '{Episode Title} | {Episode CleanTitle}'),
  group('naming.group.quality', '{Quality Full} | {Quality Title}'),
  group('naming.group.mediaInfo', mediaInfo('Simple', 'Full', 'AudioCodec', 'AudioChannels', 'AudioLanguages', 'SubtitleLanguages', 'VideoCodec', 'VideoBitDepth', 'VideoDynamicRange', 'VideoDynamicRangeType')),
  group('naming.group.other', '{Release Group} | {Custom Formats} | {Custom Format:FormatName}'),
  group('naming.group.original', '{Original Title} | {Original Filename}'),
];

const radarrTokens: TokenGroup[] = [
  group('naming.group.movie', '{Movie Title} | {Movie Title:DE} | {Movie CleanTitle} | {Movie CleanTitle:DE} | {Movie TitleThe} | {Movie CleanTitleThe} | {Movie OriginalTitle} | {Movie CleanOriginalTitle} | {Movie TitleFirstCharacter} | {Movie TitleFirstCharacter:DE} | {Movie Collection} | {Movie CollectionThe} | {Movie CleanCollectionThe} | {Movie Certification} | {Release Year}'),
  group('naming.group.movieId', '{ImdbId} | {TmdbId}'),
  group('naming.group.quality', '{Quality Full} | {Quality Title}'),
  group('naming.group.mediaInfo', mediaInfo('Simple', 'Full', 'AudioCodec', 'AudioChannels', 'AudioLanguages', 'AudioLanguagesAll', 'SubtitleLanguages', 'VideoCodec', 'VideoBitDepth', 'VideoDynamicRange', 'VideoDynamicRangeType', '3D')),
  group('naming.group.releaseGroup', '{Release Group}'),
  group('naming.group.edition', '{Edition Tags}'),
  group('naming.group.customFormats', '{Custom Formats} | {Custom Format:FormatName}'),
  group('naming.group.original', '{Original Title} | {Original Filename}'),
];

export const tokensFor = (type: string): TokenGroup[] => (type === 'radarr' ? radarrTokens : sonarrTokens);

export function insertToken(value: string, token: string, start: number, end: number): { value: string; caret: number } {
  const clamp = (n: number) => Math.min(Math.max(n, 0), value.length);
  const a = Math.min(clamp(start), clamp(end));
  const b = Math.max(clamp(start), clamp(end));
  return { value: value.slice(0, a) + token + value.slice(b), caret: a + token.length };
}
