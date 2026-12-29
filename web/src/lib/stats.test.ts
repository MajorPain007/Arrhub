import { test } from 'node:test';
import assert from 'node:assert/strict';
import { failureRate, failuresOf, isEmpty, ringOf, statsPath, ticksOf, type IndexerStat, type Stats } from './stats.ts';
import { appMenu, routeOf } from './menu.ts';
import { pageOf } from './apps.ts';
import { hrefFor, parseHash } from './router.ts';
import { useLang } from './i18n.ts';
import { read } from '../testkit.ts';
import { germanApps } from '../lang/apps.sample.ts';

const stat = (name: string, more: Partial<IndexerStat> = {}): IndexerStat => ({
  indexerId: 1,
  indexerName: name,
  averageResponseTime: 0,
  averageGrabResponseTime: 0,
  numberOfQueries: 0,
  numberOfGrabs: 0,
  numberOfRssQueries: 0,
  numberOfAuthQueries: 0,
  numberOfFailedQueries: 0,
  numberOfFailedGrabs: 0,
  numberOfFailedRssQueries: 0,
  numberOfFailedAuthQueries: 0,
  ...more,
});

test('the statistics read indexerstats of API v1, a date range limits them by local days', () => {
  assert.equal(statsPath('/api/i/p/api/v1', '', ''), '/api/i/p/api/v1/indexerstats');
  const start = new Date(2026, 11, 1).toISOString();
  const end = new Date(2026, 11, 14, 23, 59, 59, 999).toISOString();
  assert.equal(statsPath('/api/i/p/api/v1', '2026-12-01', '2026-12-14'), `/api/i/p/api/v1/indexerstats?startDate=${encodeURIComponent(start)}&endDate=${encodeURIComponent(end)}`);
  assert.equal(statsPath('/a', '2026-12-01', ''), `/a/indexerstats?startDate=${encodeURIComponent(start)}`);
  assert.equal(statsPath('/a', '', '2026-12-14'), `/a/indexerstats?endDate=${encodeURIComponent(end)}`);
});

test('the axis starts at 0, ends at or above the largest value and counts in whole steps', () => {
  assert.deepEqual(ticksOf(0), [0, 1]);
  assert.deepEqual(ticksOf(3), [0, 1, 2, 3]);
  assert.deepEqual(ticksOf(100, true), [0, 20, 40, 60, 80, 100]);
  assert.ok(ticksOf(47).at(-1)! >= 47);
});

test('the slices of a ring follow each other and fill it', () => {
  assert.deepEqual(ringOf([1, 3]), [{ start: 0, size: 25 }, { start: 25, size: 75 }]);
  assert.deepEqual(ringOf([0]), [{ start: 0, size: 0 }]);
});

test('the failure rate is the share of all requests, 0 without any', () => {
  assert.equal(failureRate(stat('a', { numberOfQueries: 8, numberOfGrabs: 2, numberOfFailedQueries: 1 })), 10);
  assert.equal(failureRate(stat('a')), 0);
});

test('failures add up failed queries, grabs, RSS and auth queries', () => {
  assert.equal(failuresOf(stat('a', { numberOfFailedQueries: 1, numberOfFailedGrabs: 2, numberOfFailedRssQueries: 3, numberOfFailedAuthQueries: 4 })), 10);
});

test('statistics without indexers, user agents and hosts are empty', () => {
  const none: Stats = { indexers: [], userAgents: [], hosts: [] };
  assert.equal(isEmpty(none), true);
  assert.equal(isEmpty({ ...none, indexers: [stat('a')] }), false);
  assert.equal(isEmpty({ ...none, userAgents: [{ userAgent: 'Sonarr', numberOfQueries: 1, numberOfGrabs: 0 }] }), false);
});

test('the Prowlarr menu has Stats below Indexers and it opens the statistics page', () => {
  useLang('en');
  assert.deepEqual(appMenu('prowlarr').map((m) => m.label), ['Indexers', 'Search', 'History', 'Settings', 'System']);
  useLang('de', germanApps);
  assert.equal(appMenu('prowlarr')[0].children![0].label, 'Statistiken');
  useLang('en');
  const r = routeOf('p', appMenu('prowlarr')[0].children![0]);
  assert.deepEqual(parseHash(hrefFor(r)), r);
  assert.equal(pageOf('prowlarr', r), 'stats');
  assert.equal(pageOf('sonarr', r), null);
});

test('the statistics page draws its own bars from app.css colours and shows an empty state', () => {
  const src = read('pages/ProwlarrStats.svelte') + read('components/ChartCard.svelte');
  assert.doesNotMatch(src, /#[0-9a-f]{3,8}\b|rgb\(/i);
  assert.match(src, /var\(--chart1\)/);
  assert.match(src, /<Empty /);
  assert.match(src, /statsPath\(/);
  assert.match(src, /type="date"/);
});
