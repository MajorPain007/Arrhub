import type { Option } from './config.ts';
import { sizeText } from './format.ts';
import { t } from './i18n.ts';

export type RField = { key: string; label: string; kind: 'text' | 'number' | 'checkbox' | 'select' | 'list' | 'tags' | 'path'; options?: Option[]; help?: string };

export type RecordDef = {
  path: string;
  fields: RField[];
  editable: boolean;
  fresh: () => Record<string, unknown>;
  title: (r: Record<string, unknown>) => string;
  columns?: { key?: string; label: string; text: (r: Record<string, unknown>) => string; href?: (instance: string) => string }[];
  badges?: (r: Record<string, unknown>) => { text: string; tone?: string }[];
  protect?: (r: Record<string, unknown>) => boolean;
  usage?: string;
};

const text = (r: Record<string, unknown>, k: string) => String(r[k] ?? '');

const delayText = (v: unknown) => (Number(v) ? t(Number(v) === 1 ? 'rec.minute' : 'rec.minutes', { delay: Number(v) }) : t('rec.noDelay'));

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
  columns: [
    { label: t('rec.preferredProtocol'), text: (r) => t(r.enableUsenet && (r.preferredProtocol === 'usenet' || !r.enableTorrent) ? (r.enableTorrent ? 'rec.preferUsenet' : 'rec.onlyUsenet') : r.enableUsenet ? 'rec.preferTorrent' : 'rec.onlyTorrent') },
    { label: t('rec.usenetDelay'), text: (r) => (r.enableUsenet ? delayText(r.usenetDelay) : '-') },
    { label: t('rec.torrentDelay'), text: (r) => (r.enableTorrent ? delayText(r.torrentDelay) : '-') },
  ],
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
  badges: (r) => [
    ...(r.required as string[]).map((text) => ({ text, tone: 'ok' })),
    ...(r.ignored as string[]).map((text) => ({ text, tone: 'err' })),
    ...(r.enabled ? [] : [{ text: t('arr.disabled') }]),
  ],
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
  columns: [
    { label: t('rec.host'), text: (r) => text(r, 'host') },
    { label: t('rec.remotePath'), text: (r) => text(r, 'remotePath') },
    { label: t('rec.localPath'), text: (r) => text(r, 'localPath') },
  ],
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
  columns: [
    { key: 'title', label: t('rec.title'), text: (r) => text(r, 'title') },
    { key: 'tvdbId', label: t('rec.tvdbId'), text: (r) => text(r, 'tvdbId') },
  ],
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
  columns: [
    { key: 'tmdbId', label: t('rec.tmdbId'), text: (r) => text(r, 'tmdbId') },
    { key: 'movieTitle', label: t('rec.title'), text: (r) => text(r, 'movieTitle') },
    { key: 'movieYear', label: t('rec.year'), text: (r) => text(r, 'movieYear') },
  ],
});

const root = (): RecordDef => ({
  path: 'rootfolder',
  editable: false,
  fields: [{ key: 'path', label: t('rec.path'), kind: 'path' }],
  fresh: () => ({ path: '' }),
  title: (r) => text(r, 'path'),
  columns: [
    { label: t('rec.path'), text: (r) => text(r, 'path'), href: (id) => `#/app/${id}/library/import` },
    { label: t('rec.freeSpace'), text: (r) => (r.accessible === false ? t('rec.notAccessible') : sizeText(Number(r.freeSpace))) },
    { label: t('rec.unmapped'), text: (r) => String((r.unmappedFolders as unknown[] | undefined)?.length ?? 0) },
  ],
});

const tag = (): RecordDef => ({
  path: 'tag',
  editable: true,
  fields: [{ key: 'label', label: t('rec.label'), kind: 'text', help: t('rec.labelHelp') }],
  fresh: () => ({ label: '' }),
  title: (r) => text(r, 'label'),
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
  badges: (r) => [r.enableRss && t('prov.can.enableRss'), r.enableAutomaticSearch && t('prov.can.enableAutomaticSearch'), r.enableInteractiveSearch && t('prov.can.enableInteractiveSearch')].filter((x): x is string => !!x).map((text) => ({ text, tone: 'ok' })),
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
