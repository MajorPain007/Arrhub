export type Scope = 'read' | 'full';

export type ApiToken = {
  id: string;
  name: string;
  scope: Scope;
  created: string;
  lastUsed?: string;
};

export const maxTokenName = 64;

export const scopeHints: Record<Scope, string> = {
  read: 'Only reads: GET on arrhub and on instance endpoints without secrets.',
  full: 'Everything a logged-in user may do, except managing logins and tokens.',
};

const format = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

export function when(iso: string | undefined): string {
  if (!iso) return 'never';
  return (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? dayFormat : format).format(new Date(iso));
}

export type TokenGroup = { title: string; tokens: string[] };

const split = (s: string) => s.split(' | ');

const group = (title: string, tokens: string): TokenGroup => ({ title, tokens: split(tokens) });

const mediaInfo = (...names: string[]) => names.map((n) => `{MediaInfo ${n}}`).join(' | ');

const sonarrTokens: TokenGroup[] = [
  group('Series', ['Title', 'CleanTitle', 'TitleYear', 'CleanTitleYear', 'TitleWithoutYear', 'CleanTitleWithoutYear', 'TitleThe', 'CleanTitleThe', 'TitleTheYear', 'CleanTitleTheYear', 'TitleTheWithoutYear', 'CleanTitleTheWithoutYear', 'TitleFirstCharacter', 'Year'].map((n) => `{Series ${n}}`).join(' | ')),
  group('Series ID', '{ImdbId} | {TvdbId} | {TmdbId} | {TvMazeId}'),
  group('Season', '{season:0} | {season:00}'),
  group('Episode', '{episode:0} | {episode:00}'),
  group('Air Date', '{Air-Date} | {Air Date}'),
  group('Episode Title', '{Episode Title} | {Episode CleanTitle}'),
  group('Quality', '{Quality Full} | {Quality Title}'),
  group('Media Info', mediaInfo('Simple', 'Full', 'AudioCodec', 'AudioChannels', 'AudioLanguages', 'SubtitleLanguages', 'VideoCodec', 'VideoBitDepth', 'VideoDynamicRange', 'VideoDynamicRangeType')),
  group('Other', '{Release Group} | {Custom Formats} | {Custom Format:FormatName}'),
  group('Original', '{Original Title} | {Original Filename}'),
];

const radarrTokens: TokenGroup[] = [
  group('Movie', '{Movie Title} | {Movie Title:DE} | {Movie CleanTitle} | {Movie CleanTitle:DE} | {Movie TitleThe} | {Movie CleanTitleThe} | {Movie OriginalTitle} | {Movie CleanOriginalTitle} | {Movie TitleFirstCharacter} | {Movie TitleFirstCharacter:DE} | {Movie Collection} | {Movie CollectionThe} | {Movie CleanCollectionThe} | {Movie Certification} | {Release Year}'),
  group('Movie ID', '{ImdbId} | {TmdbId}'),
  group('Quality', '{Quality Full} | {Quality Title}'),
  group('Media Info', mediaInfo('Simple', 'Full', 'AudioCodec', 'AudioChannels', 'AudioLanguages', 'AudioLanguagesAll', 'SubtitleLanguages', 'VideoCodec', 'VideoBitDepth', 'VideoDynamicRange', 'VideoDynamicRangeType', '3D')),
  group('Release Group', '{Release Group}'),
  group('Edition', '{Edition Tags}'),
  group('Custom Formats', '{Custom Formats} | {Custom Format:FormatName}'),
  group('Original', '{Original Title} | {Original Filename}'),
];

export const tokensFor = (type: string): TokenGroup[] => (type === 'radarr' ? radarrTokens : sonarrTokens);

export function insertToken(value: string, token: string, start: number, end: number): { value: string; caret: number } {
  const clamp = (n: number) => Math.min(Math.max(n, 0), value.length);
  const a = Math.min(clamp(start), clamp(end));
  const b = Math.max(clamp(start), clamp(end));
  return { value: value.slice(0, a) + token + value.slice(b), caret: a + token.length };
}
