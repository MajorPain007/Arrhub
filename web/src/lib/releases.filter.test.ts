import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterReleases, type ReleaseRow } from './releases.ts';

const row = (guid: string, over: Partial<ReleaseRow> = {}): ReleaseRow => ({
  guid,
  indexerId: 1,
  indexer: 'NZBgeek',
  title: 'Show.S01E01.1080p.WEB-DL',
  quality: 'WEBDL-1080p',
  language: 'English',
  size: 1,
  ageMinutes: 1,
  age: '1 min',
  seeders: null,
  leechers: null,
  score: 0,
  rejected: false,
  rejections: [],
  ...over,
});

const rows = [
  row('a'),
  row('b', { title: 'Other.Thing.720p', indexer: 'DrunkenSlug', quality: 'HDTV-720p', language: 'German', rejected: true }),
  row('c', { title: 'Third.Release', indexer: 'NZBgeek', quality: 'Bluray-2160p', language: 'English, German' }),
];
const ids = (r: ReleaseRow[]) => r.map((x) => x.guid);

test('empty or blank text filters nothing and keeps order', () => {
  assert.deepEqual(ids(filterReleases(rows, '', false)), ['a', 'b', 'c']);
  assert.deepEqual(ids(filterReleases(rows, '   ', false)), ['a', 'b', 'c']);
});

test('text matches title, indexer, quality and language case-insensitively', () => {
  assert.deepEqual(ids(filterReleases(rows, 'THIRD', false)), ['c']);
  assert.deepEqual(ids(filterReleases(rows, 'drunken', false)), ['b']);
  assert.deepEqual(ids(filterReleases(rows, 'bluray', false)), ['c']);
  assert.deepEqual(ids(filterReleases(rows, 'german', false)), ['b', 'c']);
});

test('words are combined with AND across fields', () => {
  assert.deepEqual(ids(filterReleases(rows, 'nzbgeek german', false)), ['c']);
  assert.deepEqual(ids(filterReleases(rows, '  nzbgeek   1080p ', false)), ['a']);
  assert.deepEqual(ids(filterReleases(rows, 'nzbgeek drunken', false)), []);
});

test('hideRejected removes rejected rows', () => {
  assert.deepEqual(ids(filterReleases(rows, '', true)), ['a', 'c']);
  assert.deepEqual(ids(filterReleases(rows, 'german', true)), ['c']);
});

test('input is not modified', () => {
  const copy = [...rows];
  filterReleases(rows, 'a', true);
  assert.deepEqual(rows, copy);
});
