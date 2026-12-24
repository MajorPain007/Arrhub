import { finishedDownloads, queueInterval, type Queue } from './activity.ts';
import { messageOf, request } from './api.ts';
import { t } from './i18n.ts';
import { poll } from './poll.ts';
import { toast } from './toast.svelte.ts';

export const live = $state<{ queue: Queue | null; error: string }>({ queue: null, error: '' });

let latest = 0;
const removed = new Set<string>();

export const markRemoved = (keys: string[]) => keys.forEach((k) => removed.add(k));
let watchers = 0;
let stop = () => {};

export async function reloadQueue() {
  const mine = ++latest;
  try {
    const fresh = await request<Queue>('GET', '/api/activity/queue');
    if (mine !== latest) return;
    const done = finishedDownloads(live.queue, fresh, removed);
    const left = new Set(fresh.items.map((i) => i.key));
    for (const key of removed) if (!left.has(key)) removed.delete(key);
    live.queue = fresh;
    if (done.length) toast(done.length === 1 ? t('queue.finishedOne', { title: done[0].title }) : t('queue.finished', { count: done.length }), true);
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
