import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finishedDownloads, shines, type Queue, type QueueItem } from './activity.ts';

function item(key: string, over: Partial<QueueItem> = {}): QueueItem {
  return { key, instance: 'sonarr', type: 'sonarr', title: key, size: 100, left: 0, progress: 100, timeLeft: 0, status: 'downloading', warnings: [], ...over };
}

function queue(items: QueueItem[], errors: Queue['errors'] = []): Queue {
  return { items, downloaders: [], errors };
}

test('an item shines only while it is downloading and not yet complete', () => {
  assert.equal(shines(item('a', { progress: 40 })), true);
  assert.equal(shines(item('a', { progress: 0 })), true);
  assert.equal(shines(item('a', { progress: 99.5 })), true);
});

test('paused, queued and complete items do not shine', () => {
  assert.equal(shines(item('a', { progress: 40, status: 'paused' })), false);
  assert.equal(shines(item('a', { progress: 40, status: 'queued' })), false);
  assert.equal(shines(item('a', { progress: 100 })), false);
});

test('a SAB row follows its own status', () => {
  const sab = { instance: 'sab', nzoId: '1', category: 'tv', priority: 'Normal', status: 'Paused' };
  assert.equal(shines(item('a', { progress: 40, type: 'sabnzbd', sab })), false);
  assert.equal(shines(item('a', { progress: 40, type: 'sabnzbd', sab: { ...sab, status: 'Downloading' } })), true);
});

test('an item that vanished at 100 percent is finished', () => {
  const a = item('a');
  assert.deepEqual(finishedDownloads(queue([a]), queue([])), [a]);
});

test('an item that vanished before 100 percent was cancelled, not finished', () => {
  assert.deepEqual(finishedDownloads(queue([item('a', { progress: 60 })]), queue([])), []);
});

test('the first poll without a previous queue finishes nothing', () => {
  assert.deepEqual(finishedDownloads(null, queue([item('a')])), []);
});

test('items still present in the next queue do not count', () => {
  assert.deepEqual(finishedDownloads(queue([item('a'), item('b')]), queue([item('a', { progress: 100 })])).map((i) => i.key), ['b']);
});

test('an unreachable instance hides its rows without finishing them', () => {
  const prev = queue([item('a', { instance: 'sonarr' }), item('b', { instance: 'radarr', type: 'radarr' })]);
  const next = queue([], [{ instance: 'sonarr', error: 'timeout' }]);
  assert.deepEqual(finishedDownloads(prev, next).map((i) => i.key), ['b']);
});

test('an unreachable SAB instance is matched through the sab instance', () => {
  const sab = { instance: 'sab', nzoId: '1', category: 'tv', priority: 'Normal', status: 'Downloading' };
  const prev = queue([item('s', { instance: 'other', type: 'sabnzbd', sab })]);
  assert.deepEqual(finishedDownloads(prev, queue([], [{ instance: 'sab', error: 'down' }])), []);
});

test('finished items keep the order of the previous queue', () => {
  const prev = queue([item('c'), item('a'), item('b')]);
  assert.deepEqual(finishedDownloads(prev, queue([item('a')])).map((i) => i.key), ['c', 'b']);
});

test('a download removed by the user at 100 percent is not finished', () => {
  const a = item('a');
  assert.deepEqual(finishedDownloads(queue([a]), queue([]), new Set(['a'])), []);
});

test('a download that failed or was blocked at 100 percent is not finished', () => {
  for (const over of [{ state: 'failed' }, { state: 'failedPending' }, { state: 'importBlocked' }, { status: 'failed' }]) {
    assert.deepEqual(finishedDownloads(queue([item('a', over)]), queue([])), [], JSON.stringify(over));
  }
});
