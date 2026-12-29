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

export type Chart = { title: string; kind: 'columns' | 'rows' | 'ring'; rows: { label: string; values: number[] }[]; series?: string[]; stacked?: boolean; percent?: boolean; wide?: boolean };

const dayStart = (day: string) => new Date(`${day}T00:00:00`).toISOString();

const dayEnd = (day: string) => new Date(`${day}T23:59:59.999`).toISOString();

export function statsPath(api: string, from: string, to: string): string {
  const query = new URLSearchParams();
  if (from) query.set('startDate', dayStart(from));
  if (to) query.set('endDate', dayEnd(to));
  const q = query.toString();
  return `${api}/indexerstats${q ? `?${q}` : ''}`;
}

export function ticksOf(top: number, percent = false): number[] {
  const goal = top || 1;
  const rough = goal / 6;
  const power = 10 ** Math.floor(Math.log10(rough));
  const nice = [1, 2, 5, 10].find((n) => n * power >= rough)! * power;
  const step = percent ? nice : Math.max(1, nice);
  return Array.from({ length: Math.ceil(goal / step - 1e-9) + 1 }, (_, n) => Number((n * step).toFixed(6)));
}

export function ringOf(values: number[]): { start: number; size: number }[] {
  const total = values.reduce((a, b) => a + b, 0);
  let start = 0;
  return values.map((v) => {
    const size = total ? (v / total) * 100 : 0;
    const slice = { start, size };
    start += size;
    return slice;
  });
}

export const failuresOf = (s: IndexerStat): number => s.numberOfFailedQueries + s.numberOfFailedGrabs + s.numberOfFailedRssQueries + s.numberOfFailedAuthQueries;

export function failureRate(s: IndexerStat): number {
  const all = s.numberOfQueries + s.numberOfRssQueries + s.numberOfAuthQueries + s.numberOfGrabs;
  return all ? (failuresOf(s) / all) * 100 : 0;
}

export const isEmpty = (s: Stats): boolean => s.indexers.length === 0 && s.userAgents.length === 0 && s.hosts.length === 0;
