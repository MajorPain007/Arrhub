import { size } from './activity.ts';
import type { Episode } from './detail.ts';
import { runtimeText } from './facts.ts';
import { known } from './pick.ts';

export const episodeColumnsKey = 'arrhub.episode.columns';

export const episodeColumns = [
  { key: 'absolute', label: 'Absolute #' },
  { key: 'runtime', label: 'Runtime' },
  { key: 'size', label: 'Size' },
  { key: 'languages', label: 'Languages' },
  { key: 'audio', label: 'Audio' },
  { key: 'video', label: 'Video' },
  { key: 'subtitles', label: 'Subtitles' },
  { key: 'formats', label: 'Formats' },
  { key: 'score', label: 'Score' },
];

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
      return f ? size(f.size ?? 0) : '';
    case 'languages':
      return names(f?.languages);
    case 'audio':
      return [m?.audioCodec, m?.audioChannels].filter(Boolean).join(' ');
    case 'video':
      return [m?.videoCodec, m?.videoDynamicRangeType || m?.videoDynamicRange].filter(Boolean).join(' ');
    case 'subtitles':
      return m?.subtitles ?? '';
    case 'formats':
      return names(f?.customFormats);
    case 'score':
      return f?.customFormats?.length ? `${(f.customFormatScore ?? 0) < 0 ? '' : '+'}${f.customFormatScore ?? 0}` : '';
    default:
      return '';
  }
}
