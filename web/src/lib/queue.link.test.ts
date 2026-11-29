import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemRoute, queueCount, sabControls, type Queue, type QueueItem } from './activity.ts';
import { barOf, overviewSidebar, segmentsOf, sidebarOf } from './menu.ts';
import { hrefFor } from './router.ts';

const base: QueueItem = { key: 'k', instance: 'sonarr', type: 'sonarr', title: 'Show', size: 0, left: 0, progress: 0, timeLeft: 0, status: '', warnings: [] };
const sabRow: QueueItem = { ...base, key: 's', instance: 'sab', type: 'sabnzbd', sab: { instance: 'sab', nzoId: 'n', category: 'tv', priority: 'Normal', status: 'Downloading' } };
const queue: Queue = { items: [{ ...base, seriesId: 3 }, { ...base, key: 'b', instance: 'radarr', type: 'radarr', movieId: 9 }, sabRow, { ...base, key: 'c', sab: { ...sabRow.sab!, instance: 'sab' } }], downloaders: [], errors: [] };

test('a queue title links to the series or movie in its instance', () => {
  assert.deepEqual(itemRoute({ ...base, seriesId: 3 }), { page: 'app', id: 'sonarr', area: 'library', item: 3 });
  assert.deepEqual(itemRoute({ ...base, instance: 'radarr', type: 'radarr', movieId: 9 }), { page: 'app', id: 'radarr', area: 'library', item: 9 });
  assert.equal(hrefFor(itemRoute({ ...base, seriesId: 3 })!), '#/app/sonarr/library/3');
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
  const app = { id: 'sonarr', type: 'sonarr' };
  const route = { page: 'app' as const, id: 'sonarr', area: 'activity' as const, sub: 'history' };
  assert.deepEqual(segmentsOf('sonarr', route, 'sonarr').map((s) => [s.label, s.queue]), [['Queue', 'sonarr'], ['History', undefined], ['Blocklist', undefined], ['Manual Import', undefined]]);
  assert.equal(barOf({ page: 'app', id: 'sonarr' }, app).items.find((e) => e.label === 'Activity')?.queue, 'sonarr');
  assert.equal(barOf({ page: 'app', id: 'sonarr' }, app).items.find((e) => e.label === 'Calendar')?.queue, undefined);
  assert.equal(overviewSidebar({ page: 'overview' }).top.find((e) => e.label === 'Activity')?.queue, '');
  assert.equal(barOf({ page: 'overview' }).items.find((e) => e.label === 'Activity')?.queue, '');
  const closed = sidebarOf({ page: 'app', id: 'sonarr' }, [{ id: 'sonarr', type: 'sonarr', name: 'S' }]).apps[0];
  assert.equal(closed.items.find((i) => i.label === 'Activity')?.queue, 'sonarr');
  const open = sidebarOf(route, [{ id: 'sonarr', type: 'sonarr', name: 'S' }]).apps[0];
  const act = open.items.find((i) => i.label === 'Activity')!;
  assert.equal(act.queue, undefined);
  assert.equal(act.children.find((c) => c.label === 'Queue')?.queue, 'sonarr');
});
