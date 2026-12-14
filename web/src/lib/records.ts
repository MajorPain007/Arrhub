import type { Option } from './config.ts';
import { sizeText } from './format.ts';
import { t } from './i18n.ts';

export type RField = { key: string; label: string; kind: 'text' | 'number' | 'checkbox' | 'select' | 'list' | 'tags'; options?: Option[]; help?: string };

export type RecordDef = {
  path: string;
  fields: RField[];
  editable: boolean;
  fresh: () => Record<string, unknown>;
  title: (r: Record<string, unknown>) => string;
  summary: (r: Record<string, unknown>) => string;
  protect?: (r: Record<string, unknown>) => boolean;
  usage?: string;
};

const text = (r: Record<string, unknown>, k: string) => String(r[k] ?? '');

const delay = (): RecordDef => ({
  path: 'delayprofile',
  editable: true,
  fields: [
    {
      key: 'preferredProtocol',
      label: t('rec.preferredProtocol'),
      kind: 'select',
      options: [
        { value: 'usenet', name: t('rec.preferUsenet') },
        { value: 'torrent', name: t('rec.preferTorrent') },
      ],
    },
    { key: 'enableUsenet', label: t('rec.enableUsenet'), kind: 'checkbox' },
    { key: 'usenetDelay', label: t('rec.usenetDelay'), kind: 'number' },
    { key: 'enableTorrent', label: t('rec.enableTorrent'), kind: 'checkbox' },
    { key: 'torrentDelay', label: t('rec.torrentDelay'), kind: 'number' },
    { key: 'bypassIfHighestQuality', label: t('rec.bypassIfHighestQuality'), kind: 'checkbox' },
    { key: 'bypassIfAboveCustomFormatScore', label: t('rec.bypassIfAboveCustomFormatScore'), kind: 'checkbox' },
    { key: 'minimumCustomFormatScore', label: t('rec.minimumCustomFormatScore'), kind: 'number' },
    { key: 'tags', label: t('arr.tags'), kind: 'tags', help: t('rec.delayTags') },
  ],
  fresh: () => ({
    enableUsenet: true,
    enableTorrent: true,
    preferredProtocol: 'usenet',
    usenetDelay: 0,
    torrentDelay: 0,
    bypassIfHighestQuality: false,
    bypassIfAboveCustomFormatScore: false,
    minimumCustomFormatScore: 0,
    tags: [],
  }),
  title: (r) => (r.id === 1 ? t('rec.default') : t('rec.profile', { id: text(r, 'id') })),
  summary: (r) => t('rec.delaySummary', { protocol: text(r, 'preferredProtocol'), usenet: r.enableUsenet ? t('rec.minutes', { count: Number(r.usenetDelay) }) : t('rec.off'), torrent: r.enableTorrent ? t('rec.minutes', { count: Number(r.torrentDelay) }) : t('rec.off') }),
  protect: (r) => r.id === 1,
});

const release = (): RecordDef => ({
  path: 'releaseprofile',
  editable: true,
  fields: [
    { key: 'name', label: t('common.name'), kind: 'text' },
    { key: 'enabled', label: t('arr.enabled'), kind: 'checkbox' },
    { key: 'required', label: t('rec.required'), kind: 'list', help: t('rec.termHelp') },
    { key: 'ignored', label: t('rec.ignored'), kind: 'list', help: t('rec.termHelp') },
    { key: 'tags', label: t('arr.tags'), kind: 'tags' },
  ],
  fresh: () => ({ name: '', enabled: true, required: [], ignored: [], tags: [], indexerId: 0 }),
  title: (r) => text(r, 'name') || t('rec.profile', { id: text(r, 'id') }),
  summary: (r) => t('rec.releaseSummary', { state: t(r.enabled ? 'arr.enabled' : 'arr.disabled'), required: (r.required as unknown[]).length, ignored: (r.ignored as unknown[]).length }),
});

const mapping = (): RecordDef => ({
  path: 'remotepathmapping',
  editable: true,
  fields: [
    { key: 'host', label: t('rec.host'), kind: 'text', help: t('rec.hostHelp') },
    { key: 'remotePath', label: t('rec.remotePath'), kind: 'text' },
    { key: 'localPath', label: t('rec.localPath'), kind: 'text' },
  ],
  fresh: () => ({ host: '', remotePath: '', localPath: '' }),
  title: (r) => text(r, 'host'),
  summary: (r) => `${text(r, 'remotePath')} → ${text(r, 'localPath')}`,
});

const sonarrExclusion = (): RecordDef => ({
  path: 'importlistexclusion',
  editable: true,
  fields: [
    { key: 'title', label: t('rec.title'), kind: 'text' },
    { key: 'tvdbId', label: t('rec.tvdbId'), kind: 'number' },
  ],
  fresh: () => ({ title: '', tvdbId: '' }),
  title: (r) => text(r, 'title'),
  summary: (r) => t('rec.tvdbSummary', { id: text(r, 'tvdbId') }),
});

const radarrExclusion = (): RecordDef => ({
  path: 'exclusions',
  editable: true,
  fields: [
    { key: 'movieTitle', label: t('rec.title'), kind: 'text' },
    { key: 'movieYear', label: t('rec.year'), kind: 'number' },
    { key: 'tmdbId', label: t('rec.tmdbId'), kind: 'number' },
  ],
  fresh: () => ({ movieTitle: '', movieYear: 0, tmdbId: '' }),
  title: (r) => text(r, 'movieTitle'),
  summary: (r) => t('rec.tmdbSummary', { id: text(r, 'tmdbId') }) + (r.movieYear ? `, ${r.movieYear}` : ''),
});

const root = (): RecordDef => ({
  path: 'rootfolder',
  editable: false,
  fields: [{ key: 'path', label: t('rec.path'), kind: 'text' }],
  fresh: () => ({ path: '' }),
  title: (r) => text(r, 'path'),
  summary: (r) => (r.accessible === false ? t('rec.notAccessible') : t('rec.free', { size: sizeText(Number(r.freeSpace)) })),
});

const tag = (): RecordDef => ({
  path: 'tag',
  editable: true,
  fields: [{ key: 'label', label: t('rec.label'), kind: 'text', help: t('rec.labelHelp') }],
  fresh: () => ({ label: '' }),
  title: (r) => text(r, 'label'),
  summary: () => '',
  usage: 'tag/detail',
});

const appProfile = (): RecordDef => ({
  path: 'appprofile',
  editable: true,
  fields: [
    { key: 'name', label: t('common.name'), kind: 'text' },
    { key: 'enableRss', label: t('prov.flag.enableRss'), kind: 'checkbox' },
    { key: 'enableInteractiveSearch', label: t('prov.flag.enableInteractiveSearch'), kind: 'checkbox' },
    { key: 'enableAutomaticSearch', label: t('prov.flag.enableAutomaticSearch'), kind: 'checkbox' },
    { key: 'minimumSeeders', label: t('rec.minimumSeeders'), kind: 'number', help: t('rec.minimumSeedersHelp') },
  ],
  fresh: () => ({ name: '', enableRss: true, enableInteractiveSearch: true, enableAutomaticSearch: true, minimumSeeders: 1 }),
  title: (r) => text(r, 'name'),
  summary: (r) => [r.enableRss && t('prov.can.enableRss'), r.enableInteractiveSearch && t('prov.can.enableInteractiveSearch'), r.enableAutomaticSearch && t('prov.can.enableAutomaticSearch')].filter(Boolean).join(', ') || t('rec.off'),
});

export function recordDef(section: string, type: string): RecordDef | undefined {
  switch (section) {
    case 'delayprofile':
      return delay();
    case 'releaseprofile':
      return release();
    case 'remotepathmapping':
      return mapping();
    case 'exclusions':
      return type === 'sonarr' ? sonarrExclusion() : radarrExclusion();
    case 'rootfolder':
      return root();
    case 'tag':
      return tag();
    case 'appprofile':
      return appProfile();
  }
}

export function usageOf(detail: Record<string, unknown>): number {
  return Object.entries(detail)
    .filter(([k, v]) => k !== 'id' && k !== 'label' && Array.isArray(v))
    .reduce((n, [, v]) => n + (v as unknown[]).length, 0);
}

export function toRecord(def: RecordDef, original: Record<string, unknown>, draft: Record<string, unknown>): Record<string, unknown> {
  const out = { ...original };
  for (const f of def.fields) {
    const v = draft[f.key];
    switch (f.kind) {
      case 'number':
        out[f.key] = v === '' ? null : Number(v);
        break;
      case 'list':
        out[f.key] = String(v)
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
        break;
      default:
        out[f.key] = v;
    }
  }
  return out;
}

export function draftOfRecord(def: RecordDef, record: Record<string, unknown>): Record<string, unknown> {
  const draft: Record<string, unknown> = {};
  for (const f of def.fields) {
    const v = record[f.key];
    draft[f.key] = f.kind === 'list' ? ((v as string[]) ?? []).join('\n') : f.kind === 'tags' ? [...((v as number[]) ?? [])] : f.kind === 'checkbox' ? v === true : (v ?? '');
  }
  return draft;
}
