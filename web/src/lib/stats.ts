export type IndexerStat = {
  indexerId: number;
  indexerName: string;
  averageResponseTime: number;
  averageGrabResponseTime: number;
  numberOfQueries: number;
  numberOfGrabs: number;
  numberOfRssQueries: number;
  numberOfAuthQueries: number;
  numberOfFailedQueries: number;
  numberOfFailedGrabs: number;
  numberOfFailedRssQueries: number;
  numberOfFailedAuthQueries: number;
};

export type Counts = { numberOfQueries: number; numberOfGrabs: number };

export type Stats = { indexers: IndexerStat[]; userAgents: (Counts & { userAgent: string })[]; hosts: (Counts & { host: string })[] };

export type Bar = { label: string; value: number; width: number };

const dayStart = (day: string) => new Date(`${day}T00:00:00`).toISOString();

const dayEnd = (day: string) => new Date(`${day}T23:59:59.999`).toISOString();

export function statsPath(api: string, from: string, to: string): string {
  const query = new URLSearchParams();
  if (from) query.set('startDate', dayStart(from));
  if (to) query.set('endDate', dayEnd(to));
  const q = query.toString();
  return `${api}/indexerstats${q ? `?${q}` : ''}`;
}

export function barsOf<T>(rows: T[], label: (r: T) => string, value: (r: T) => number): Bar[] {
  const list = rows.map((r) => ({ label: label(r), value: value(r) })).sort((a, b) => b.value - a.value);
  const max = list[0]?.value ?? 0;
  return list.map((b) => ({ ...b, width: max ? (b.value / max) * 100 : 0 }));
}

export const failuresOf = (s: IndexerStat): number => s.numberOfFailedQueries + s.numberOfFailedGrabs + s.numberOfFailedRssQueries + s.numberOfFailedAuthQueries;

export const isEmpty = (s: Stats): boolean => s.indexers.length === 0 && s.userAgents.length === 0 && s.hosts.length === 0;
