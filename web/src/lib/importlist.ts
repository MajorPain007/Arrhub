import { t, type Key } from './i18n.ts';

export type Option = { value: string; name: string };

export type Extra = { key: string; label: string; kind: 'root' | 'profile' | 'select' | 'checkbox'; options?: Option[] };

type Spec = [key: string, kind: Extra['kind'], values?: string[]];

const specs: Record<string, Spec[]> = {
  sonarr: [
    ['rootFolderPath', 'root'],
    ['qualityProfileId', 'profile'],
    ['shouldMonitor', 'select', ['all', 'future', 'missing', 'existing', 'recent', 'pilot', 'firstSeason', 'lastSeason', 'none']],
    ['monitorNewItems', 'select', ['all', 'none']],
    ['seriesType', 'select', ['standard', 'daily', 'anime']],
    ['seasonFolder', 'checkbox'],
    ['searchForMissingEpisodes', 'checkbox'],
  ],
  radarr: [
    ['rootFolderPath', 'root'],
    ['qualityProfileId', 'profile'],
    ['monitor', 'select', ['movieOnly', 'movieAndCollection', 'none']],
    ['minimumAvailability', 'select', ['announced', 'inCinemas', 'released']],
    ['searchOnAdd', 'checkbox'],
  ],
};

type Values = Record<string, unknown>;

export const extraFields = (type: string): Extra[] =>
  (specs[type] ?? []).map(([key, kind, values]) => ({ key, kind, label: t(`list.${key}` as Key), options: values?.map((value) => ({ value, name: t(`list.${key}.${value}` as Key) })) }));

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
