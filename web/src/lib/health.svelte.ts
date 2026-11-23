import { request } from './api.ts';
import { countsOf, healthPath, type Counts } from './health.ts';
import type { Instance } from './instances.ts';
import { poll } from './poll.ts';

export const health = $state<Record<string, Counts | null>>({});

const interval = 60000;

async function reload(instances: Instance[]) {
  await Promise.all(
    instances.map(async (i) => {
      const path = healthPath(i.type, i.id);
      if (!path) return;
      try {
        health[i.id] = countsOf(await request<unknown>('GET', path));
      } catch {
        health[i.id] = null;
      }
    }),
  );
}

export const watchHealth = (instances: Instance[]): (() => void) => poll(() => reload(instances), interval);
