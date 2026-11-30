import { test } from 'node:test';
import assert from 'node:assert/strict';
import { badgeCount, badgeText, isRunning, errorRowKey, errorOutdated, duration, historyPages, historyUrl, limitText, markFailed, posterUrl, rate, sabRetry, size, removeArr, removeDefaults, sabAll, sabDelete, sabItem, sabPriority, sabSpeedLimit, send, sabCategories, sabChangeCategory, arrOwned, moveAll, moveProblem, needsImport, canImport, attentionCount, shownItems, selectedOf, toggleAll, type History, type QueueItem } from './activity.ts';

const base: QueueItem = { key: 'k', instance: 'sonarr', type: 'sonarr', title: 'Show', size: 0, left: 0, progress: 0, timeLeft: 0, status: '', warnings: [] };

test('poster of a series or movie goes through the MediaCover proxy of its instance', () => {
  assert.equal(posterUrl({ ...base, seriesId: 12 }), '/api/i/sonarr/MediaCover/12/poster-250.jpg');
  assert.equal(posterUrl({ ...base, instance: 'radarr-4k', type: 'radarr', movieId: 7 }), '/api/i/radarr-4k/MediaCover/7/poster-250.jpg');
});

test('items without series or movie have no poster', () => {
  assert.equal(posterUrl({ ...base, instance: 'sab', type: 'sabnzbd' }), '');
});

const sab = '/api/i/sab/api?output=json&mode=';

test('removing an arr entry with one queue id deletes it with both choices in the query', () => {
  assert.deepEqual(removeArr({ ...base, queueIds: [5] }, true, false), { method: 'DELETE', path: '/api/i/sonarr/api/v3/queue/5?removeFromClient=true&blocklist=false' });
  assert.deepEqual(removeArr({ ...base, instance: 'radarr', type: 'radarr', queueIds: [9] }, false, true), { method: 'DELETE', path: '/api/i/radarr/api/v3/queue/9?removeFromClient=false&blocklist=true' });
});

test('removing a season pack deletes all its queue ids in one bulk call', () => {
  assert.deepEqual(removeArr({ ...base, queueIds: [5, 6, 7] }, true, true), {
    method: 'DELETE',
    path: '/api/i/sonarr/api/v3/queue/bulk?removeFromClient=true&blocklist=true',
    body: { ids: [5, 6, 7] },
  });
});

test('SABnzbd actions on one download use mode=queue with the nzo id', () => {
  assert.deepEqual(sabItem('sab', 'SABnzbd_nzo_1', 'pause'), { method: 'GET', path: `${sab}queue&name=pause&value=SABnzbd_nzo_1` });
  assert.deepEqual(sabItem('sab', 'SABnzbd_nzo_1', 'resume'), { method: 'GET', path: `${sab}queue&name=resume&value=SABnzbd_nzo_1` });
  assert.deepEqual(sabPriority('sab', 'SABnzbd_nzo_1', 1), { method: 'GET', path: `${sab}queue&name=priority&value=SABnzbd_nzo_1&value2=1` });
});

test('SABnzbd delete keeps files unless asked', () => {
  assert.deepEqual(sabDelete('sab', 'n1', false), { method: 'GET', path: `${sab}queue&name=delete&value=n1&del_files=0` });
  assert.deepEqual(sabDelete('sab', 'n1', true), { method: 'GET', path: `${sab}queue&name=delete&value=n1&del_files=1` });
});

test('SABnzbd pause and resume of the whole queue', () => {
  assert.deepEqual(sabAll('sab', 'pause'), { method: 'GET', path: `${sab}pause` });
  assert.deepEqual(sabAll('sab', 'resume'), { method: 'GET', path: `${sab}resume` });
});

test('SABnzbd speed limit in percent, KB/s or none', () => {
  assert.deepEqual(sabSpeedLimit('sab', 50, '%'), { method: 'GET', path: `${sab}config&name=speedlimit&value=50` });
  assert.deepEqual(sabSpeedLimit('sab', 400, 'KB/s'), { method: 'GET', path: `${sab}config&name=speedlimit&value=400K` });
  assert.deepEqual(sabSpeedLimit('sab', 0, 'KB/s'), { method: 'GET', path: `${sab}config&name=speedlimit&value=0` });
});

test('instance ids and nzo ids are escaped', () => {
  assert.equal(sabItem('my sab', 'a&b', 'pause').path, '/api/i/my%20sab/api?output=json&mode=queue&name=pause&value=a%26b');
});

test('a SABnzbd answer with status false becomes an error with its message', async () => {
  const real = globalThis.fetch;
  const answer = (body: unknown) => async () => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  try {
    globalThis.fetch = answer({ status: false, error: 'No such nzo' });
    await assert.rejects(send(sabItem('sab', 'n1', 'pause')), /No such nzo/);
    globalThis.fetch = answer({ position: -1 });
    await assert.rejects(send(sabPriority('sab', 'gone', 1)), /does not know/);
    globalThis.fetch = answer({ status: true });
    await send(sabItem('sab', 'n1', 'pause'));
  } finally {
    globalThis.fetch = real;
  }
});

test('speed limit text', () => {
  assert.equal(limitText({ instance: 'sab', paused: false, speed: 0, speedLimit: 0, speedLimitPercent: 0 }), 'No limit');
  assert.equal(limitText({ instance: 'sab', paused: false, speed: 0, speedLimit: 409600, speedLimitPercent: 100 }), '400 KB/s');
  assert.equal(limitText({ instance: 'sab', paused: false, speed: 0, speedLimit: 5242880, speedLimitPercent: 50 }), '50 % (5.0 MB/s)');
});

test('sizes, rates and durations', () => {
  assert.equal(size(512 * 1024), '512 KB');
  assert.equal(size(3 * 1024 * 1024), '3.0 MB');
  assert.equal(size(1.5 * 1024 * 1024 * 1024), '1.5 GB');
  assert.equal(size(40 * 2 ** 40), '40.0 TB');
  assert.equal(rate(400 * 1024), '400 KB/s');
  assert.equal(duration(45), '45 s');
  assert.equal(duration(125), '2 min');
  assert.equal(duration(3 * 3600 + 5 * 60), '3 h 5 min');
});

test('history url carries the page and only the filters that are set', () => {
  assert.equal(historyUrl(1, '', ''), '/api/activity/history?page=1');
  assert.equal(historyUrl(3, 'radarr-4k', 'failed'), '/api/activity/history?page=3&instance=radarr-4k&type=failed');
  assert.equal(historyUrl(2, '', '', true), '/api/activity/history?page=2&fresh=1');
});

test('history pages round up and are at least one', () => {
  const h = (total: number): History => ({ items: [], page: 1, pageSize: 50, total, truncated: false, errors: [] });
  assert.equal(historyPages(h(0)), 1);
  assert.equal(historyPages(h(50)), 1);
  assert.equal(historyPages(h(51)), 2);
});

test('marking a grab as failed posts to the history of its instance, retrying asks SABnzbd with mode=retry', () => {
  assert.deepEqual(markFailed('sonarr', 12), { method: 'POST', path: '/api/i/sonarr/api/v3/history/failed/12' });
  assert.deepEqual(sabRetry('sab', 'n1'), { method: 'GET', path: `${sab}retry&value=n1` });
});

const running: QueueItem = { ...base, status: 'downloading' };

test('badge text counts only running downloads and adds up the speed of all downloaders', () => {
  const dl = (speed: number) => ({ instance: 'sab', paused: false, speed, speedLimit: 0, speedLimitPercent: 0 });
  assert.equal(badgeText({ items: [], downloaders: [dl(0)], errors: [] }), '');
  assert.equal(badgeText({ items: [running], downloaders: [dl(2 * 1024 * 1024)], errors: [] }), '1 download · 2.0 MB/s');
  assert.equal(badgeText({ items: [running, running, running], downloaders: [dl(1024 * 1024), dl(1024 * 1024)], errors: [] }), '3 downloads · 2.0 MB/s');
  assert.equal(badgeText({ items: [running], downloaders: [], errors: [] }), '1 download · 0 KB/s');
});

test('badge count is the number of running downloads', () => {
  assert.equal(badgeCount({ items: [], downloaders: [], errors: [] }), 0);
  assert.equal(badgeCount({ items: [running, running, { ...base, status: 'paused' }], downloaders: [], errors: [] }), 2);
});

test('paused, queued, failed and finished rows are not running and the badge stays hidden without a running one', () => {
  const sab = (status: string) => ({ ...running, sab: { instance: 'sab', nzoId: 'n', category: '', priority: 'Normal', status } });
  assert.equal(isRunning(running), true);
  assert.equal(isRunning(sab('Downloading')), true);
  assert.equal(isRunning(sab('Paused')), false);
  assert.equal(isRunning(sab('Queued')), false);
  for (const status of ['paused', 'queued', 'failed', 'completed', 'warning', '']) assert.equal(isRunning({ ...base, status }), false, status);
  const dl = { instance: 'sab', paused: false, speed: 0, speedLimit: 0, speedLimitPercent: 0 };
  assert.equal(badgeText({ items: [sab('Paused'), { ...base, status: 'queued' }], downloaders: [dl], errors: [] }), '');
  assert.equal(badgeText({ items: [sab('Paused'), running], downloaders: [dl], errors: [] }), '1 download · 0 KB/s');
});

test('an action error is tied to its row and goes when the row is gone', () => {
  const rows = [{ ...base, key: 'a' }, { ...base, key: 'b' }];
  assert.equal(errorRowKey(rows, 'b'), 'b');
  assert.equal(errorRowKey(rows, 'all/sab'), '');
  assert.equal(errorRowKey(undefined, 'b'), '');
  assert.equal(errorOutdated(rows, 'b'), false);
  assert.equal(errorOutdated([rows[0]], 'b'), true);
  assert.equal(errorOutdated([], 'b'), true);
  assert.equal(errorOutdated(rows, ''), false);
});

const dl = (key: string, instance: string, extra: Partial<QueueItem> = {}): QueueItem => ({ ...base, key, title: `T${key}`, instance, type: 'sabnzbd', sab: { instance, nzoId: `n${key}`, category: 'tv', priority: 'Normal', status: 'Downloading' }, ...extra });

test('categories are read with get_cats and a download changes its category with change_cat', () => {
  assert.deepEqual(sabCategories('sab'), { method: 'GET', path: '/api/i/sab/api?output=json&mode=get_cats' });
  assert.deepEqual(sabChangeCategory('sab', 'n1', 'my cat'), { method: 'GET', path: `${sab}change_cat&value=n1&value2=my%20cat` });
});

test('only downloads that belong to Sonarr or Radarr need the warning', () => {
  const owned = dl('b', 'sonarr', { type: 'sonarr', queueIds: [4] });
  assert.deepEqual(arrOwned([dl('a', 'sab'), owned]), [owned]);
  assert.deepEqual(arrOwned([dl('a', 'sab')]), []);
});

test('selection works per SABnzbd instance and ignores rows that are gone', () => {
  const items = [dl('a', 'sab'), dl('b', 'sab'), dl('c', 'sab2')];
  assert.deepEqual(selectedOf(items, { a: true, c: true, gone: true }, 'sab').map((i) => i.key), ['a']);
  assert.deepEqual(toggleAll({}, items, 'sab'), { a: true, b: true });
  assert.deepEqual(toggleAll({ a: true, b: true, c: true }, items, 'sab'), { c: true });
  assert.deepEqual(toggleAll({ a: true }, items, 'sab'), { a: true, b: true });
});

test('moving continues after a failure and names each download that failed', async () => {
  const calls: string[] = [];
  const run = async (c: { path: string }) => {
    calls.push(c.path);
    if (c.path.includes('value=nb&')) throw new Error('no such job');
  };
  const failed = await moveAll([dl('a', 'sab'), dl('b', 'sab'), dl('c', 'sab')], 'movies', run);
  assert.equal(calls.length, 3);
  assert.deepEqual(failed.map((f) => [f.item.key, f.error]), [['b', 'no such job']]);
  assert.deepEqual(await moveAll([dl('a', 'sab')], 'movies', async () => {}), []);
});

test('moving explains why it cannot start yet', () => {
  assert.equal(moveProblem(true, '', ''), 'The categories are still loading');
  assert.equal(moveProblem(false, 'HTTP 502', ''), 'Close this dialog and try again');
  assert.match(moveProblem(false, '', ''), /no category/);
  assert.equal(moveProblem(false, '', 'tv'), '');
  assert.equal(moveProblem(false, 'late error', 'tv'), '');
});

test('removing from the queue defaults to client removal only, without blocklist or file deletion', () => {
  assert.deepEqual(removeDefaults(), { fromClient: true, blocklist: false, deleteFiles: false });
});

test('needsImport is true for arr rows waiting for, blocked on or failing import', () => {
  for (const state of ['importPending', 'importBlocked', 'failedPending']) {
    assert.equal(needsImport({ ...base, state }), true);
    assert.equal(needsImport({ ...base, type: 'radarr', state }), true);
  }
  for (const trackedStatus of ['warning', 'error']) {
    assert.equal(needsImport({ ...base, state: 'downloading', trackedStatus }), true);
    assert.equal(needsImport({ ...base, type: 'radarr', trackedStatus }), true);
  }
});

test('needsImport is false for plain downloads, finished imports and SABnzbd rows', () => {
  assert.equal(needsImport({ ...base, state: 'downloading', trackedStatus: 'ok' }), false);
  assert.equal(needsImport({ ...base, state: 'downloading' }), false);
  assert.equal(needsImport({ ...base, state: 'imported', trackedStatus: 'ok' }), false);
  assert.equal(needsImport({ ...base, type: 'sabnzbd', instance: 'sab' }), false);
  assert.equal(needsImport({ ...base, type: 'sabnzbd', instance: 'sab', state: 'importBlocked', trackedStatus: 'error' }), false);
});

const mixed: QueueItem[] = [
  { ...base, key: 'a', state: 'downloading', trackedStatus: 'ok' },
  { ...base, key: 'b', state: 'importBlocked', trackedStatus: 'warning' },
  { ...base, key: 'c', type: 'sabnzbd', instance: 'sab' },
  { ...base, key: 'd', type: 'radarr', state: 'downloading', trackedStatus: 'error' },
];

test('attentionCount counts the rows that need an import', () => {
  assert.equal(attentionCount(mixed), 2);
  assert.equal(attentionCount([]), 0);
});

test('shownItems returns everything in order, or only the rows needing attention without touching the input', () => {
  const copy = structuredClone(mixed);
  assert.deepEqual(shownItems(mixed, false).map((i) => i.key), ['a', 'b', 'c', 'd']);
  assert.deepEqual(shownItems(mixed, true).map((i) => i.key), ['b', 'd']);
  assert.deepEqual(mixed, copy);
});

test('canImport is true for finished arr downloads that wait for or are blocked on import', () => {
  for (const state of ['importPending', 'importBlocked']) {
    assert.equal(canImport({ ...base, state }), true, state);
    assert.equal(canImport({ ...base, type: 'radarr', state }), true, state);
  }
});

test('canImport does not depend on a download id', () => {
  assert.equal(canImport({ ...base, state: 'importPending' }), true);
  assert.equal(canImport({ ...base, state: 'importPending', downloadId: 'ABC' }), true);
  assert.equal(canImport({ ...base, state: 'downloading', downloadId: 'ABC' }), false);
});

test('canImport is false while downloading, even with a warning or error', () => {
  assert.equal(canImport({ ...base, state: 'downloading' }), false);
  for (const trackedStatus of ['ok', 'warning', 'error']) {
    assert.equal(canImport({ ...base, state: 'downloading', trackedStatus }), false, trackedStatus);
    assert.equal(canImport({ ...base, type: 'radarr', state: 'downloading', trackedStatus }), false, trackedStatus);
  }
});

test('canImport is false for failedPending, imported, importing and a missing state', () => {
  for (const state of ['failedPending', 'imported', 'importing']) {
    assert.equal(canImport({ ...base, state }), false, state);
    assert.equal(canImport({ ...base, type: 'radarr', state }), false, state);
  }
  assert.equal(canImport(base), false);
  assert.equal(canImport({ ...base, trackedStatus: 'error' }), false);
});

test('canImport is never true for SABnzbd rows', () => {
  for (const state of ['importPending', 'importBlocked']) {
    assert.equal(canImport({ ...base, type: 'sabnzbd', instance: 'sab', state }), false, state);
  }
  assert.equal(canImport({ ...base, type: 'sabnzbd', instance: 'sab', state: 'importBlocked', trackedStatus: 'error', downloadId: 'X' }), false);
});

test('canImport leaves needsImport unchanged for rows it rejects', () => {
  assert.equal(needsImport({ ...base, state: 'failedPending' }), true);
  assert.equal(canImport({ ...base, state: 'failedPending' }), false);
  assert.equal(needsImport({ ...base, state: 'downloading', trackedStatus: 'warning' }), true);
  assert.equal(canImport({ ...base, state: 'downloading', trackedStatus: 'warning' }), false);
});
