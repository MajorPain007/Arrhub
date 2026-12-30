import { availabilities, movieMonitors, newItems, seriesTypes, typeLabel } from './add.ts';
import { monitorValues } from './detail.ts';
import type { Topic } from './explain.ts';
import { t, type Key } from './i18n.ts';
import type { Provider } from './providers.ts';

export type Option = { value: string; name: string };

export type Extra = { key: string; label: string; kind: 'root' | 'profile' | 'select' | 'checkbox'; options?: Option[]; topic?: Topic };

type Spec = [key: string, kind: Extra['kind'], values?: readonly string[], topic?: Topic];

const specs = (): Record<string, Spec[]> => ({
  sonarr: [
    ['searchForMissingEpisodes', 'checkbox'],
    ['shouldMonitor', 'select', monitorValues, 'monitor'],
    ['monitorNewItems', 'select', newItems, 'monitorNew'],
    ['rootFolderPath', 'root'],
    ['qualityProfileId', 'profile'],
    ['seriesType', 'select', seriesTypes, 'seriesType'],
    ['seasonFolder', 'checkbox'],
  ],
  radarr: [
    ['monitor', 'select', movieMonitors],
    ['searchOnAdd', 'checkbox'],
    ['minimumAvailability', 'select', availabilities, 'availability'],
    ['qualityProfileId', 'profile'],
    ['rootFolderPath', 'root'],
  ],
});

type Values = Record<string, unknown>;

export const extraFields = (type: string): Extra[] =>
  (specs()[type] ?? []).map(([key, kind, values, topic]) => ({ key, kind, topic, label: t(`list.${key}` as Key), options: values?.map((value) => ({ value, name: key === 'seriesType' ? typeLabel(value) : t(`list.${key}.${value}` as Key) })) }));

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

const personKind = 'TMDbPersonImport';

export const personList = (lists: Provider[] | null, tmdbId: number): Provider | undefined => lists?.find((l) => l.implementation === personKind && Number(l.fields.find((f) => f.name === 'personId')?.value) === tmdbId);

export function newPersonList(schemas: Provider[], name: string, tmdbId: number): Provider {
  const schema = schemas.find((s) => s.implementation === personKind)!;
  return { ...schema, name: `${name} - ${tmdbId}`, fields: schema.fields.map((f) => (f.name === 'personId' ? { ...f, value: String(tmdbId) } : f)) };
}

export function refreshText(span: unknown): string {
  const [, days = 0, hours = 0, minutes = 0, seconds = 0] = (/^(?:(\d+)\.)?(\d+):(\d+):(\d+)/.exec(String(span ?? '')) ?? []).map(Number);
  const total = (days || 0) * 24 + hours;
  const refreshInterval = total ? t('span.hours', { hours: total }) : minutes ? t('span.minutes', { minutes }) : t('span.seconds', { seconds });
  return t('prov.refreshes', { refreshInterval });
}
