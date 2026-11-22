export type Option = { value: string | number; name: string };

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

const protocols: Option[] = [
  { value: 'usenet', name: 'Prefer Usenet' },
  { value: 'torrent', name: 'Prefer Torrent' },
];

const text = (r: Record<string, unknown>, k: string) => String(r[k] ?? '');

const delay: RecordDef = {
  path: 'delayprofile',
  editable: true,
  fields: [
    { key: 'preferredProtocol', label: 'Preferred protocol', kind: 'select', options: protocols },
    { key: 'enableUsenet', label: 'Enable Usenet', kind: 'checkbox' },
    { key: 'usenetDelay', label: 'Usenet delay (minutes)', kind: 'number' },
    { key: 'enableTorrent', label: 'Enable Torrent', kind: 'checkbox' },
    { key: 'torrentDelay', label: 'Torrent delay (minutes)', kind: 'number' },
    { key: 'bypassIfHighestQuality', label: 'Bypass if highest quality', kind: 'checkbox' },
    { key: 'bypassIfAboveCustomFormatScore', label: 'Bypass if above custom format score', kind: 'checkbox' },
    { key: 'minimumCustomFormatScore', label: 'Minimum custom format score', kind: 'number' },
    { key: 'tags', label: 'Tags', kind: 'tags', help: 'Without tags the profile applies to nothing but the default.' },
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
  title: (r) => (r.id === 1 ? 'Default' : `Profile ${text(r, 'id')}`),
  summary: (r) => `${r.preferredProtocol}, Usenet ${r.enableUsenet ? `${r.usenetDelay} min` : 'off'}, Torrent ${r.enableTorrent ? `${r.torrentDelay} min` : 'off'}`,
  protect: (r) => r.id === 1,
};

const release: RecordDef = {
  path: 'releaseprofile',
  editable: true,
  fields: [
    { key: 'name', label: 'Name', kind: 'text' },
    { key: 'enabled', label: 'Enabled', kind: 'checkbox' },
    { key: 'required', label: 'Must contain', kind: 'list', help: 'One term or regular expression per line.' },
    { key: 'ignored', label: 'Must not contain', kind: 'list', help: 'One term or regular expression per line.' },
    { key: 'tags', label: 'Tags', kind: 'tags' },
  ],
  fresh: () => ({ name: '', enabled: true, required: [], ignored: [], tags: [], indexerId: 0 }),
  title: (r) => text(r, 'name') || `Profile ${text(r, 'id')}`,
  summary: (r) => `${r.enabled ? 'Enabled' : 'Disabled'}, ${(r.required as unknown[]).length} required, ${(r.ignored as unknown[]).length} ignored`,
};

const mapping: RecordDef = {
  path: 'remotepathmapping',
  editable: true,
  fields: [
    { key: 'host', label: 'Host', kind: 'text', help: 'The host name of the download client.' },
    { key: 'remotePath', label: 'Remote path', kind: 'text' },
    { key: 'localPath', label: 'Local path', kind: 'text' },
  ],
  fresh: () => ({ host: '', remotePath: '', localPath: '' }),
  title: (r) => text(r, 'host'),
  summary: (r) => `${text(r, 'remotePath')} → ${text(r, 'localPath')}`,
};

const sonarrExclusion: RecordDef = {
  path: 'importlistexclusion',
  editable: true,
  fields: [
    { key: 'title', label: 'Title', kind: 'text' },
    { key: 'tvdbId', label: 'TVDB ID', kind: 'number' },
  ],
  fresh: () => ({ title: '', tvdbId: '' }),
  title: (r) => text(r, 'title'),
  summary: (r) => `TVDB ${text(r, 'tvdbId')}`,
};

const radarrExclusion: RecordDef = {
  path: 'exclusions',
  editable: true,
  fields: [
    { key: 'movieTitle', label: 'Title', kind: 'text' },
    { key: 'movieYear', label: 'Year', kind: 'number' },
    { key: 'tmdbId', label: 'TMDB ID', kind: 'number' },
  ],
  fresh: () => ({ movieTitle: '', movieYear: 0, tmdbId: '' }),
  title: (r) => text(r, 'movieTitle'),
  summary: (r) => `TMDB ${text(r, 'tmdbId')}${r.movieYear ? `, ${r.movieYear}` : ''}`,
};

const root: RecordDef = {
  path: 'rootfolder',
  editable: false,
  fields: [{ key: 'path', label: 'Path', kind: 'text' }],
  fresh: () => ({ path: '' }),
  title: (r) => text(r, 'path'),
  summary: (r) => `${r.accessible === false ? 'Not accessible' : `${gigabytes(r.freeSpace)} free`}`,
};

const tag: RecordDef = {
  path: 'tag',
  editable: true,
  fields: [{ key: 'label', label: 'Label', kind: 'text', help: 'The app stores tags in lower case.' }],
  fresh: () => ({ label: '' }),
  title: (r) => text(r, 'label'),
  summary: () => '',
  usage: 'tag/detail',
};

export function gigabytes(bytes: unknown): string {
  const n = Number(bytes);
  return Number.isFinite(n) ? `${(n / 1024 ** 3).toFixed(1)} GB` : '?';
}

export function recordDef(section: string, type: string): RecordDef | undefined {
  switch (section) {
    case 'delayprofile':
      return delay;
    case 'releaseprofile':
      return type === 'sonarr' ? release : undefined;
    case 'remotepathmapping':
      return mapping;
    case 'exclusions':
      return type === 'sonarr' ? sonarrExclusion : radarrExclusion;
    case 'rootfolder':
      return root;
    case 'tag':
      return tag;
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
      case 'select':
        out[f.key] = typeof original[f.key] === 'number' ? Number(v) : v;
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
