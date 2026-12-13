import { sizeText } from './format.ts';
import type { Episode } from './detail.ts';
import { runtimeText } from './facts.ts';
import { known } from './pick.ts';
import { signedScore } from './releases.ts';

export const episodeColumnsKey = 'arrhub.episode.columns';

export const episodeColumns = [
  { key: 'absolute', label: 'Absolute #' },
  { key: 'path', label: 'Path' },
  { key: 'relativePath', label: 'Relative Path' },
  { key: 'runtime', label: 'Runtime' },
  { key: 'languages', label: 'Languages' },
  { key: 'audio', label: 'Audio' },
  { key: 'video', label: 'Video' },
  { key: 'dynamicRange', label: 'Video Dynamic Range' },
  { key: 'audioLanguages', label: 'Audio Languages' },
  { key: 'subtitles', label: 'Subtitles' },
  { key: 'size', label: 'Size' },
  { key: 'releaseGroup', label: 'Release Group' },
  { key: 'formats', label: 'Formats' },
  { key: 'score', label: 'Score' },
  { key: 'indexerFlags', label: 'Indexer Flags' },
];

const flags = ['Freeleech', 'Halfleech', 'DoubleUpload', 'Internal', 'Scene', 'Freeleech75', 'Freeleech25', 'Nuked'];

const languageNames = new Intl.DisplayNames(['en'], { type: 'language' });

function languageName(code: string): string {
  const short = code.split('_')[0];
  if (short === 'und') return 'Unknown';
  try {
    return languageNames.of(short) ?? short;
  } catch {
    return short;
  }
}

const languageList = (raw?: string) => [...new Set((raw ?? '').split('/').filter(Boolean).map(languageName))].join(', ');

const inOrder = (list: string[]) => episodeColumns.map((c) => c.key).filter((k) => list.includes(k));

export const storedEpisodeColumns = (raw: string | null): string[] => inOrder(known(episodeColumns.map((c) => c.key), raw, []));

export const toggleEpisodeColumn = (list: string[], key: string): string[] => inOrder(list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

const names = (list?: { name?: string }[]) => (list ?? []).map((x) => x.name).filter(Boolean).join(', ');

export function episodeCell(key: string, e: Episode): string {
  const f = e.episodeFile;
  const m = f?.mediaInfo;
  switch (key) {
    case 'absolute':
      return e.absoluteEpisodeNumber === undefined ? '' : String(e.absoluteEpisodeNumber);
    case 'runtime':
      return runtimeText(e.runtime);
    case 'size':
      return f ? sizeText(f.size ?? 0) : '';
    case 'languages':
      return names(f?.languages);
    case 'audio':
      return [m?.audioCodec, m?.audioChannels].filter(Boolean).join(' ');
    case 'path':
      return f?.path ?? '';
    case 'relativePath':
      return f?.relativePath ?? '';
    case 'video':
      return m?.videoCodec ?? '';
    case 'dynamicRange':
      return m?.videoDynamicRangeType || m?.videoDynamicRange || '';
    case 'audioLanguages':
      return languageList(m?.audioLanguages);
    case 'subtitles':
      return languageList(m?.subtitles);
    case 'releaseGroup':
      return f?.releaseGroup ?? '';
    case 'indexerFlags':
      return flags.filter((_, i) => (f?.indexerFlags ?? 0) & (1 << i)).join(', ');
    case 'formats':
      return names(f?.customFormats);
    case 'score':
      return f?.customFormats?.length ? signedScore(f.customFormatScore ?? 0, f.customFormats.length) : '';
    default:
      return '';
  }
}
