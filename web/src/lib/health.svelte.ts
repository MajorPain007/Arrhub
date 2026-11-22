import { request } from './api.ts';
import { countHealth, healthPath, type Counts, type Health } from './health.ts';
import type { Instance } from './instances.ts';
import { poll } from './poll.ts';

export const health = $state<Record<string, Counts>>({});

const interval = 60000;

async function reload(instances: Instance[]) {
  await Promise.all(
    instances.map(async (i) => {
      const path = healthPath(i.type, i.id);
      if (!path) return;
      try {
        health[i.id] = countHealth(await request<Health[]>('GET', path));
      } catch {
        delete health[i.id];
      }
    }),
  );
}

export const watchHealth = (instances: Instance[]): (() => void) => poll(() => reload(instances), interval);
