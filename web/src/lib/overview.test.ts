import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attention, freeText, latestFor, latestStatus, tilesOf, upcoming, upcomingUrl, type Latest, type Overview, type OverviewInstance } from './overview.ts';
import type { Instance } from './instances.ts';
import type { CalendarItem } from './calendar.ts';
import type { QueueItem } from './activity.ts';

const inst = (o: Partial<OverviewInstance>): OverviewInstance => ({
  id: 'a', type: 'sonarr', name: 'Sonarr', short: '', reachable: true, version: '4', errors: [], health: [], paused: false, disks: [],
  series: 0, episodes: 0, movies: 0, size: 0, queue: 0, speed: 0, ...o,
});
const overview = (instances: OverviewInstance[]): Overview => ({ instances, totals: { series: 0, episodes: 0, movies: 0, size: 0, queue: 0, speed: 0 }, latest: [] });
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

test('before the overview arrives every instance has a tile with the state of its health check', () => {
  const list = [
    { id: 'a', type: 'sonarr', name: 'Sonarr' },
    { id: 's', type: 'sabnzbd', name: '' },
  ] as Instance[];
  const tiles = tilesOf(null, list, { a: { errors: 0, warnings: 1 } });
  assert.deepEqual(tiles.map((t) => [t.i.id, t.i.name, t.i.type, t.state, t.ready]), [['a', 'Sonarr', 'sonarr', 'warn', false], ['s', '', 'sabnzbd', 'unknown', false]]);
  assert.deepEqual(tilesOf(null, null, {}), []);
});

test('with the overview the tiles come from it and unreachable apps are red', () => {
  const o = overview([inst({ id: 'a', health: [{ type: 'error', message: 'e' }] }), inst({ id: 'b', reachable: false })]);
  const tiles = tilesOf(o, [{ id: 'z', type: 'sonarr', name: 'Z' }] as Instance[], {});
  assert.deepEqual(tiles.map((t) => [t.i.id, t.state, t.ready]), [['a', 'err', true], ['b', 'err', true]]);
});

test('the newest titles are loading, ready or unreachable when every library app failed', () => {
  assert.equal(latestStatus(null), 'loading');
  assert.equal(latestStatus(overview([inst({ id: 'a' }), inst({ id: 'b', type: 'radarr', reachable: false })])), 'ready');
  assert.equal(latestStatus(overview([inst({ id: 'a', reachable: false }), inst({ id: 'p', type: 'prowlarr' })])), 'unreachable');
  assert.equal(latestStatus(overview([inst({ id: 'p', type: 'prowlarr' })])), 'ready');
});

test('failed downloads of an app that is not in the overview are not listed', () => {
  const list = attention(overview([inst({ id: 'shown' })]), [download({ instance: 'hidden', title: 'Bad', status: 'failed' }), download({ key: 'j', instance: 'shown', title: 'Worse', status: 'failed' })]);
  assert.deepEqual(list.map((a) => a.text), ['Sonarr: download failed, Worse']);
});

const lat = (instance: string, id: number): Latest => ({ instance, type: 'sonarr', id, title: `T${id}`, added: '2026-01-01T00:00:00Z' });

test('latestFor takes the titles of the chosen instance from the instance itself', () => {
  const o = overview([inst({ id: 'A', latest: [lat('A', 1)] }), inst({ id: 'B', latest: [lat('B', 2), lat('B', 3)] })]);
  o.latest = [lat('A', 1)];
  assert.deepEqual(latestFor(o, 'B').map((l) => l.id), [2, 3]);
});

test('latestFor of an unknown instance is empty and without a choice it is the global list', () => {
  const o = overview([inst({ id: 'A', latest: [lat('A', 1)] })]);
  o.latest = [lat('A', 1), lat('A', 9)];
  assert.deepEqual(latestFor(o, 'nope'), []);
  assert.equal(latestFor(o), o.latest);
});
