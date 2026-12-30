import { test } from 'node:test';
import assert from 'node:assert/strict';
import { episodeRoute, historyUrl, itemRoute, queueCount, sabControls, sortQueue, type Queue, type QueueItem } from './activity.ts';
import { overviewSidebar, sidebarOf } from './menu.ts';
import { hrefFor } from './router.ts';

const base: QueueItem = { key: 'k', instance: 'sonarr', type: 'sonarr', title: 'Show', size: 0, left: 0, progress: 0, timeLeft: 0, status: '', warnings: [] };
const sabRow: QueueItem = { ...base, key: 's', instance: 'sab', type: 'sabnzbd', sab: { instance: 'sab', nzoId: 'n', category: 'tv', priority: 'Normal', status: 'Downloading' } };
const queue: Queue = { items: [{ ...base, seriesId: 3 }, { ...base, key: 'b', instance: 'radarr', type: 'radarr', movieId: 9 }, sabRow, { ...base, key: 'c', sab: { ...sabRow.sab!, instance: 'sab' } }], downloaders: [], errors: [] };

test('a queue title links to the series or movie in its instance', () => {
  assert.deepEqual(itemRoute({ ...base, seriesId: 3 }), { page: 'app', id: 'sonarr', area: 'library', item: 3 });
  assert.deepEqual(itemRoute({ ...base, instance: 'radarr', type: 'radarr', movieId: 9 }), { page: 'app', id: 'radarr', area: 'library', item: 9 });
  assert.equal(hrefFor(itemRoute({ ...base, seriesId: 3 })!), '#/app/sonarr/library/3');
});

test('only a row with one Sonarr episode has an address for the episode', () => {
  assert.deepEqual(episodeRoute({ ...base, seriesId: 3, episodeId: 77 }), { page: 'app', id: 'sonarr', area: 'library', item: 3, episode: 77 });
  assert.equal(episodeRoute({ ...base, seriesId: 3 }), null);
  assert.equal(episodeRoute({ ...base, episodeId: 77 }), null);
  assert.equal(episodeRoute({ ...base, type: 'radarr', movieId: 9, episodeId: 77 }), null);
});

test('the queue sorts text by its numbers, amounts by size and unknown times last', () => {
  const rows: QueueItem[] = [
    { ...base, key: 'a', title: 'show b', episodes: ['10x01'], size: 5, timeLeft: 0, trackedStatus: 'ok' },
    { ...base, key: 'b', title: 'Show A', episodes: ['2x10'], size: 30, timeLeft: 90, trackedStatus: 'error' },
    { ...base, key: 'c', title: 'Show C', episodes: ['2x09'], size: 9, timeLeft: 10 },
  ];
  const keys = (key: string, ascending = true) => sortQueue(rows, key, ascending).map((r) => r.key).join('');
  assert.equal(keys(''), 'abc');
  assert.equal(keys('title'), 'bac');
  assert.equal(keys('episode'), 'cba');
  assert.equal(keys('size'), 'acb');
  assert.equal(keys('size', false), 'bca');
  assert.equal(keys('timeLeft'), 'cba');
  assert.equal(keys('state', false), 'bac');
  assert.equal(rows.map((r) => r.key).join(''), 'abc');
});

test('the history asks for its order only when one is chosen', () => {
  assert.equal(historyUrl(1, 'tv', '', false, false, { sort: 'title', ascending: true }), '/api/activity/history?page=1&instance=tv&sort=title&order=ascending');
  assert.equal(historyUrl(1, 'tv', ''), '/api/activity/history?page=1&instance=tv');
});

test('rows without a series or movie have no link', () => {
  assert.equal(itemRoute(base), null);
  assert.equal(itemRoute(sabRow), null);
});

test('priority and category show on SABnzbd rows everywhere, and on Sonarr or Radarr rows only in the queue of a SABnzbd instance', () => {
  assert.equal(sabControls(sabRow, false), true);
  assert.equal(sabControls({ ...base, sab: sabRow.sab }, false), false);
  assert.equal(sabControls({ ...base, sab: sabRow.sab }, true), true);
  assert.equal(sabControls(base, true), false);
});

test('the queue badge counts all entries, or those of one instance', () => {
  assert.equal(queueCount(queue), 4);
  assert.equal(queueCount(queue, 'sonarr'), 2);
  assert.equal(queueCount(queue, 'radarr'), 1);
  assert.equal(queueCount(queue, 'sab'), 2);
  assert.equal(queueCount(null), 0);
});

test('the menu marks Queue and Activity entries with the instance whose count they show', () => {
  const route = { page: 'app' as const, id: 'sonarr', area: 'activity' as const, sub: 'history' };
  assert.equal(overviewSidebar({ page: 'overview' }).top.find((e) => e.label === 'Activity')?.queue, '');
  const closed = sidebarOf({ page: 'app', id: 'sonarr' }, [{ id: 'sonarr', type: 'sonarr', name: 'S' }]).apps[0];
  assert.equal(closed.items.find((i) => i.label === 'Activity')?.queue, 'sonarr');
  const open = sidebarOf(route, [{ id: 'sonarr', type: 'sonarr', name: 'S' }]).apps[0];
  const act = open.items.find((i) => i.label === 'Activity')!;
  assert.equal(act.queue, undefined);
  assert.equal(act.children.find((c) => c.label === 'Queue')?.queue, 'sonarr');
});
