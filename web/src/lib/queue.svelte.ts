import { queueInterval, type Queue } from './activity.ts';
import { messageOf, request } from './api.ts';
import { poll } from './poll.ts';

export const live = $state<{ queue: Queue | null; error: string }>({ queue: null, error: '' });

let latest = 0;
let watchers = 0;
let stop = () => {};

export async function reloadQueue() {
  const mine = ++latest;
  try {
    const fresh = await request<Queue>('GET', '/api/activity/queue');
    if (mine !== latest) return;
    live.queue = fresh;
    live.error = '';
  } catch (e) {
    if (mine === latest) live.error = messageOf(e);
  }
}

export function watchQueue(): () => void {
  if (watchers++ === 0) stop = poll(reloadQueue, queueInterval);
  return () => {
    if (--watchers === 0) stop();
  };
}
