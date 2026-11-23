import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attention, freeText, upcoming, upcomingUrl, type Overview, type OverviewInstance } from './overview.ts';
import type { CalendarItem } from './calendar.ts';
import type { QueueItem } from './activity.ts';

const inst = (o: Partial<OverviewInstance>): OverviewInstance => ({
  id: 'a', type: 'sonarr', name: 'Sonarr', short: '', reachable: true, version: '4', errors: [], health: [], paused: false, disks: [],
  series: 0, episodes: 0, movies: 0, size: 0, queue: 0, speed: 0, ...o,
});
const overview = (instances: OverviewInstance[]): Overview => ({ instances, totals: { series: 0, episodes: 0, movies: 0, size: 0, queue: 0, speed: 0 } });
const download = (o: Partial<QueueItem>): QueueItem => ({ key: 'k', instance: 'a', type: 'sonarr', title: 'T', size: 1, left: 1, progress: 0, timeLeft: 0, status: 'downloading', warnings: [], ...o });

test('an unreachable app needs attention and leads to the app', () => {
  const list = attention(overview([inst({ id: 'x', name: 'Kids', reachable: false, errors: ['Kids unreachable: connection refused'] })]), []);
  assert.equal(list.length, 1);
  assert.equal(list[0].level, 'err');
  assert.equal(list[0].href, '#/app/x');
  assert.equal(list[0].text, 'Kids unreachable: connection refused');
  assert.equal(attention(overview([inst({ name: 'Kids', reachable: false })]), [])[0].text, 'Kids is not reachable');
});

test('health warnings and errors are listed with the errors first and link to the status page', () => {
  const o = overview([inst({ health: [{ type: 'warning', message: 'w' }, { type: 'error', message: 'e' }] })]);
  const list = attention(o, []);
  assert.deepEqual(list.map((a) => a.level), ['err', 'warn']);
  assert.equal(list[0].href, '#/app/a/system/status');
  assert.match(list[0].text, /e$/);
});

test('a health message of Prowlarr leads to the app, which has no status page', () => {
  const list = attention(overview([inst({ id: 'p', type: 'prowlarr', health: [{ type: 'warning', message: 'w' }] })]), []);
  assert.equal(list[0].href, '#/app/p');
});

test('failed downloads are listed with the app they belong to, running ones are not', () => {
  const list = attention(overview([inst({})]), [download({ title: 'Bad', status: 'failed' }), download({ key: 'j', title: 'Stuck', state: 'importFailed' }), download({ key: 'i', title: 'Fine' })]);
  assert.deepEqual(list.map((a) => a.text.includes('Bad') || a.text.includes('Stuck')), [true, true]);
  assert.equal(list[0].href, '#/app/a/activity');
});

test('an unreachable app is not listed twice for its health', () => {
  const list = attention(overview([inst({ reachable: false, errors: ['down'], health: [{ type: 'error', message: 'x' }] })]), []);
  assert.equal(list.length, 1);
});

test('nothing to report gives an empty list', () => {
  assert.deepEqual(attention(overview([inst({})]), []), []);
});

test('upcoming keeps what is still to come, soonest first, at most n', () => {
  const at = (key: string, date: string): CalendarItem => ({ key, instance: 'a', type: 'sonarr', kind: 'episode', title: key, date, status: 'upcoming', id: 1 });
  const now = new Date('2026-11-23T12:00:00Z');
  const items = [at('late', '2026-11-25T10:00:00Z'), at('past', '2026-11-22T10:00:00Z'), at('soon', '2026-11-23T20:00:00Z'), at('far', '2026-12-30T10:00:00Z')];
  assert.deepEqual(upcoming(items, now, 2).map((i) => i.key), ['soon', 'late']);
  assert.deepEqual(upcoming(items, now, 10).map((i) => i.key), ['soon', 'late']);
});

test('the upcoming request covers a week from today with a day of margin', () => {
  assert.equal(upcomingUrl(new Date(2026, 10, 23, 15)), '/api/calendar?start=2026-11-22&end=2026-12-01');
});

test('free space shows the smallest free value of all folders', () => {
  assert.equal(freeText([]), '');
  assert.equal(freeText([{ name: 'a', free: 5 * 2 ** 30, total: 0 }, { name: 'b', free: 2 ** 30, total: 0 }]), '1.0 GB');
});
