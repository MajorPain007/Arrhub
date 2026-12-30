import { availabilities, monitorLabel, monitorOptions, newItems, seriesTypes } from './add.ts';
import { stateText } from './facts.ts';
import { t, type Key } from './i18n.ts';

export type Topic = 'monitor' | 'monitorNew' | 'seriesType' | 'availability';

const topics: Record<Topic, { title: Key; values: readonly string[]; term: (value: string) => string }> = {
  monitor: { title: 'explain.monitor', values: monitorOptions, term: monitorLabel },
  monitorNew: { title: 'lib.col.monitorNew', values: newItems, term: (v) => t(`list.monitorNewItems.${v}` as Key) },
  seriesType: { title: 'explain.seriesType', values: [...seriesTypes].reverse(), term: (v) => t(`list.seriesType.${v}` as Key) },
  availability: { title: 'lib.col.minAvailability', values: availabilities, term: stateText },
};

export function explain(topic: Topic, appName = 'Radarr'): { title: string; rows: { term: string; text: string }[] } {
  const { title, values, term } = topics[topic];
  return { title: t(title), rows: values.map((v) => ({ term: term(v), text: t(`explain.${topic}.${v}` as Key, { appName }) })) };
}
