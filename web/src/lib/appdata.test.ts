import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldText, finishedDownloads, historyDetails, historyFields, historyFieldText, queueFields, visibleItems, type HistoryItem, type Queue, type QueueItem } from './activity.ts';
import { byDay, collapseEpisodes, displayStatus, type CalendarItem } from './calendar.ts';
import { cellText, columnsOf } from './columns.ts';
import { detailsOf, historyPage, parametersOf, queryOf } from './indexerhistory.ts';
import { filterItems, libraryItems, noFilter, sortItems, sortOptions } from './library.ts';
import { indexerRows, languagesOf, pickDefinitions } from './prowlarr.ts';
import { filterHits, hitRows, sortHits, type HitRecord, type HitSort } from './prowlarrsearch.ts';
import { filterReleases, noFilter as noReleaseFilter, releaseRows, sortReleases, type ReleaseRecord, type ReleaseSort } from './releases.ts';
import type { Provider } from './providers.ts';

const bare = <T>(v: Record<string, unknown>) => v as T;

test('queue rows with only the fields the backend always sends render every column', () => {
  const item = bare<QueueItem>({ key: 'sonarr/1', instance: 'sonarr', type: 'sonarr', title: 'Show', size: 0, left: 0, progress: 100, timeLeft: 0, status: 'completed', warnings: [] });
  for (const f of queueFields) assert.equal(typeof fieldText(item, f.key), 'string', f.key);
  assert.deepEqual(visibleItems([item, item], false).length, 2);
  const q: Queue = { items: [item, item], downloaders: [], errors: [] };
  assert.deepEqual(finishedDownloads(q, { items: [], downloaders: [], errors: [] }).map((i) => i.key), ['sonarr/1', 'sonarr/1']);
});

test('history rows with only the fields the backend always sends render every column and the details', () => {
  const item = bare<HistoryItem>({ key: 'sab/x', instance: 'sab', type: 'sabnzbd', event: 'completed', title: 'Name', time: '' });
  for (const f of historyFields) assert.equal(typeof historyFieldText(item, f.key), 'string', f.key);
  assert.deepEqual(historyDetails(item), []);
});

test('calendar items without optional fields group, collapse and get a status', () => {
  const item = bare<CalendarItem>({ key: 'sonarr/1', instance: 'sonarr', type: 'sonarr', kind: 'episode', title: 'Show', date: '2026-12-14T20:00:00Z', status: 'missing', id: 1 });
  const twin = { ...item, key: 'sonarr/2', id: 2 };
  assert.equal(collapseEpisodes([item, twin]).length, 1);
  assert.equal(byDay([item, twin]).size, 1);
  assert.equal(displayStatus(item, false, new Date('2026-12-15')), 'missing');
});

test('library entries with missing or null fields become items that filter, sort and render', () => {
  for (const type of ['sonarr', 'radarr'] as const) {
    const items = libraryItems(type, [bare({ id: 1, title: null, tags: null, status: null, added: null, images: null, statistics: null, seasons: null, ratings: null }), bare({ id: 2 })]);
    assert.deepEqual(items.map((i) => [i.title, i.tagIds, i.status, i.added]), [['', [], '', ''], ['', [], '', '']]);
    assert.equal(filterItems(items, { ...noFilter, query: 'x', tag: 3, status: 'ended', profile: 2 }).length, 0);
    const ctx = { profiles: new Map(), tags: new Map() };
    for (const s of sortOptions(type)) assert.equal(sortItems(items, s.key, 'asc', ctx).length, 2, s.key);
    for (const c of columnsOf(type)) assert.equal(typeof cellText(type, c.key, items[0], ctx), 'string', c.key);
  }
});

test('releases with missing or null fields sort and filter, the same release twice gets two keys', () => {
  const rows = releaseRows([bare<ReleaseRecord>({ guid: 'g', indexerId: 1, title: null, size: null, ageMinutes: null, quality: null, languages: null, rejections: null }), bare<ReleaseRecord>({ guid: 'g', indexerId: 1 })]);
  assert.deepEqual(rows.map((r) => [r.key, r.title, r.size, r.ageMinutes]), [['1/g', '', 0, 0], ['1/g#1', '', 0, 0]]);
  for (const key of ['title', 'indexer', 'quality', 'language', 'size', 'age', 'peers', 'score'] as ReleaseSort[]) assert.equal(sortReleases(rows, key, 'desc').length, 2, key);
  assert.equal(filterReleases(rows, { ...noReleaseFilter, text: 'x', hideRejected: true }).length, 0);
  assert.equal(filterReleases(rows, { ...noReleaseFilter, quality: 'q', protocol: 'usenet', language: 'German', minGB: 1, maxGB: 2 }).length, 0);
});

test('Prowlarr search hits with missing or null fields sort and filter, the same guid counts once', () => {
  const rows = hitRows([bare<HitRecord>({ guid: 'g', indexerId: 1, title: null, size: null, ageMinutes: null, categories: null }), bare<HitRecord>({ guid: 'g', indexerId: 2 }), bare<HitRecord>({ guid: 'h', indexerId: 1 })]);
  assert.deepEqual(rows.map((r) => [r.guid, r.title, r.size, r.ageMinutes, r.fileName]), [['g', '', 0, 0, ''], ['h', '', 0, 0, '']]);
  for (const key of ['title', 'indexer', 'size', 'age', 'category', 'peers', 'grabs'] as HitSort[]) assert.equal(sortHits(rows, key, 'asc').length, 2, key);
  assert.equal(filterHits(rows, 'x').length, 0);
});

test('Prowlarr indexers and definitions with missing or null fields get facts and filter', () => {
  const p = bare<Provider>({ id: 1, name: null, enable: true, tags: null, protocol: null });
  assert.deepEqual(indexerRows([p], { statuses: [], profiles: [], tags: [] })[0].categories, []);
  assert.deepEqual(pickDefinitions([p, bare<Provider>({ language: 'en-US' })], { term: 'x', protocol: '', language: '', privacy: '' }), []);
  assert.deepEqual(languagesOf([p, bare<Provider>({ language: 'en-US' })]), ['en-US']);
});

test('Prowlarr history pages with missing records or data render', () => {
  assert.deepEqual(historyPage(bare({})), { totalRecords: 0, records: [] });
  const [r] = historyPage(bare({ totalRecords: 1, records: [{ id: 1, indexerId: 1, date: '', successful: true, eventType: 'indexerQuery', data: null }] })).records;
  assert.equal(queryOf(r), '');
  assert.equal(parametersOf(r), '');
  assert.deepEqual(detailsOf(r), []);
});
