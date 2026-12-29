import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoriesText, categoryNames, detailsOf, eventLabel, eventTypes, historyPath, pagesOf, parametersOf, queryOf, type HistoryRecord } from './indexerhistory.ts';
import { appMenu, routeOf } from './menu.ts';
import { pageOf } from './apps.ts';
import { hrefFor, parseHash } from './router.ts';
import { useLang } from './i18n.ts';
import { read } from '../testkit.ts';
import { germanApps } from '../lang/apps.sample.ts';

const api = '/api/i/p/api/v1';
const rec = (more: Partial<HistoryRecord> = {}): HistoryRecord => ({ id: 1, indexerId: 17, date: '2026-12-14T08:57:58Z', successful: true, eventType: 'indexerQuery', data: {}, ...more });

test('the history reads pages of 20 from API v1, newest first', () => {
  assert.equal(historyPath(api, 1, ''), `${api}/history?page=1&pageSize=20&sortKey=date&sortDirection=descending`);
  assert.equal(historyPath(api, 3, ''), `${api}/history?page=3&pageSize=20&sortKey=date&sortDirection=descending`);
});

test('the event type filter sends the number Prowlarr expects, failed ones ask for unsuccessful events', () => {
  assert.deepEqual([...eventTypes], ['releaseGrabbed', 'indexerQuery', 'indexerRss', 'indexerAuth', 'indexerInfoQuery']);
  assert.equal(historyPath(api, 1, 'releaseGrabbed'), `${api}/history?page=1&pageSize=20&sortKey=date&sortDirection=descending&eventType=1`);
  assert.equal(historyPath(api, 1, 'indexerQuery'), `${api}/history?page=1&pageSize=20&sortKey=date&sortDirection=descending&eventType=2`);
  assert.equal(historyPath(api, 1, 'indexerInfoQuery'), `${api}/history?page=1&pageSize=20&sortKey=date&sortDirection=descending&eventType=5`);
  assert.equal(historyPath(api, 2, 'failed'), `${api}/history?page=2&pageSize=20&sortKey=date&sortDirection=descending&successful=false`);
});

test('the page count has at least one page', () => {
  assert.equal(pagesOf(0), 1);
  assert.equal(pagesOf(20), 1);
  assert.equal(pagesOf(21), 2);
});

test('event types read like Prowlarr in both languages, unknown ones stay as they are', () => {
  useLang('en');
  assert.deepEqual(eventTypes.map(eventLabel), ['Grabbed', 'Indexer Query', 'Indexer RSS', 'Indexer Auth', 'Indexer Info Query']);
  useLang('de', germanApps);
  assert.equal(eventLabel('releaseGrabbed'), 'Erfasst');
  assert.equal(eventLabel('indexerQuery'), 'Indexer-Anfrage');
  assert.equal(eventLabel('somethingNew'), 'somethingNew');
  useLang('en');
});

test('the query column shows the query or the grabbed title', () => {
  assert.equal(queryOf(rec({ data: { query: 'arrhub' } })), 'arrhub');
  assert.equal(queryOf(rec({ eventType: 'releaseGrabbed', data: { grabTitle: 'Show.S01E01' } })), 'Show.S01E01');
  assert.equal(queryOf(rec()), '');
});

test('details list every filled data field with a label, known fields translated, the order kept', () => {
  useLang('de', germanApps);
  const d = detailsOf(rec({ data: { query: 'test', queryType: 'search', categories: '', source: 'Sonarr', host: '192.0.2.5', queryResults: '4', url: 'http://example.com/api?apikey=(hidden)', elapsedTime: '12', cached: '0', newThing: 'x' } }));
  assert.deepEqual(d, [
    { label: 'Abfrage', value: 'test' },
    { label: 'Abfragetyp', value: 'search' },
    { label: 'Quelle', value: 'Sonarr' },
    { label: 'Host', value: '192.0.2.5' },
    { label: 'Abfrageergebnisse', value: '4' },
    { label: 'Url', value: 'http://example.com/api?apikey=(hidden)' },
    { label: 'Vergangene Zeit (ms)', value: '12' },
    { label: 'Zwischengespeichert', value: '0' },
    { label: 'newThing', value: 'x' },
  ]);
  useLang('en');
});

test('the Prowlarr menu has History after Search and it opens the history page', () => {
  useLang('en');
  assert.deepEqual(appMenu('prowlarr').map((m) => m.label), ['Indexers', 'Search', 'History', 'Settings', 'System']);
  const r = routeOf('p', appMenu('prowlarr')[2]);
  assert.deepEqual(parseHash(hrefFor(r)), r);
  assert.equal(pageOf('prowlarr', r), 'indexerhistory');
  assert.equal(pageOf('radarr', r), null);
});

test('the history page pages, filters and opens details in a dialog without raw HTML', () => {
  const src = read('pages/ProwlarrHistory.svelte');
  assert.match(src, /historyPath\(/);
  assert.match(src, /<Dialog /);
  assert.match(src, /<Pager /);
  assert.match(src, /t\('ihist\.empty'\)/);
  assert.doesNotMatch(src, /\{@html/);
});

test('the parameters of a search by id show like in Prowlarr, in its order, empty ones left out', () => {
  useLang('en');
  assert.equal(parametersOf(rec({ data: { query: '', episode: '3', tvdbId: '81189', season: '2', imdbId: '' } })), 'TVDb 81189 · Season 2 · Episode 3');
  assert.equal(parametersOf(rec({ data: { query: 'x' } })), '');
  useLang('de', germanApps);
  assert.equal(parametersOf(rec({ data: { tvdbId: '81189', season: '2', episode: '3' } })), 'TVDb 81189 · Staffel 2 · Folge 3');
  useLang('en');
});

test('category numbers show as the names Prowlarr gives them, unknown numbers stay', () => {
  const names = categoryNames([{ id: 5000, name: 'TV', subCategories: [{ id: 5040, name: 'TV/HD' }] }, { id: 2000, name: 'Movies' }]);
  assert.equal(categoriesText('5000,5040, 2000,9999', names), 'TV, TV/HD, Movies, 9999');
  assert.equal(categoriesText(undefined, names), '');
  assert.equal(categoriesText('', names), '');
});
