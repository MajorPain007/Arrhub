export type Option = { value: string; name: string };

export type Extra = { key: string; label: string; kind: 'root' | 'profile' | 'select' | 'checkbox'; options?: Option[] };

const root: Extra = { key: 'rootFolderPath', label: 'Root folder', kind: 'root' };
const profile: Extra = { key: 'qualityProfileId', label: 'Quality profile', kind: 'profile' };

const extras: Record<string, Extra[]> = {
  sonarr: [
    root,
    profile,
    {
      key: 'shouldMonitor',
      label: 'Monitor',
      kind: 'select',
      options: [
        { value: 'all', name: 'All episodes' },
        { value: 'future', name: 'Future episodes' },
        { value: 'missing', name: 'Missing episodes' },
        { value: 'existing', name: 'Existing episodes' },
        { value: 'recent', name: 'Recent episodes' },
        { value: 'pilot', name: 'Pilot episode' },
        { value: 'firstSeason', name: 'First season' },
        { value: 'lastSeason', name: 'Last season' },
        { value: 'none', name: 'None' },
      ],
    },
    {
      key: 'monitorNewItems',
      label: 'Monitor new seasons',
      kind: 'select',
      options: [
        { value: 'all', name: 'All seasons' },
        { value: 'none', name: 'None' },
      ],
    },
    {
      key: 'seriesType',
      label: 'Series type',
      kind: 'select',
      options: [
        { value: 'standard', name: 'Standard' },
        { value: 'daily', name: 'Daily' },
        { value: 'anime', name: 'Anime' },
      ],
    },
    { key: 'seasonFolder', label: 'Season folders', kind: 'checkbox' },
    { key: 'searchForMissingEpisodes', label: 'Search for missing episodes', kind: 'checkbox' },
  ],
  radarr: [
    root,
    profile,
    {
      key: 'monitor',
      label: 'Monitor',
      kind: 'select',
      options: [
        { value: 'movieOnly', name: 'Movie only' },
        { value: 'movieAndCollection', name: 'Movie and collection' },
        { value: 'none', name: 'None' },
      ],
    },
    {
      key: 'minimumAvailability',
      label: 'Minimum availability',
      kind: 'select',
      options: [
        { value: 'announced', name: 'Announced' },
        { value: 'inCinemas', name: 'In cinemas' },
        { value: 'released', name: 'Released' },
      ],
    },
    { key: 'searchOnAdd', label: 'Search on add', kind: 'checkbox' },
  ],
};

type Values = Record<string, unknown>;

export const extraFields = (type: string): Extra[] => extras[type] ?? [];

function fallback(e: Extra): unknown {
  switch (e.kind) {
    case 'root':
      return '';
    case 'profile':
      return 0;
    case 'checkbox':
      return false;
    default:
      return e.options?.[0]?.value;
  }
}

export function draftExtras(p: Values, type: string): Values {
  return Object.fromEntries(
    extraFields(type).map((e) => {
      const v = p[e.key];
      const known = v != null && (e.kind !== 'select' || e.options?.some((o) => o.value === v));
      return [e.key, known ? v : fallback(e)];
    }),
  );
}

export function withExtras(p: Values, type: string, draft: Values): Values {
  const out = { ...p };
  for (const e of extraFields(type)) {
    if (e.key in draft) out[e.key] = e.kind === 'profile' ? Number(draft[e.key]) : draft[e.key];
  }
  return out;
}

export function missingExtras(type: string, draft: Values): string[] {
  return extraFields(type)
    .filter((e) => (e.kind === 'root' && !String(draft[e.key] ?? '').trim()) || (e.kind === 'profile' && !Number(draft[e.key])))
    .map((e) => e.key);
}
