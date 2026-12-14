import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterReleases, noFilter, type ReleaseRow } from './releases.ts';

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
  protocol: 'usenet',
  group: '',
  ...over,
});

const rows = [
  row('a'),
  row('b', { title: 'Other.Thing.720p', indexer: 'DrunkenSlug', quality: 'HDTV-720p', language: 'German', rejected: true }),
  row('c', { title: 'Third.Release', indexer: 'NZBgeek', quality: 'Bluray-2160p', language: 'English, German' }),
];
const ids = (r: ReleaseRow[]) => r.map((x) => x.guid);

test('empty or blank text filters nothing and keeps order', () => {
  assert.deepEqual(ids(filterReleases(rows, { ...noFilter, text: '', hideRejected: false })), ['a', 'b', 'c']);
  assert.deepEqual(ids(filterReleases(rows, { ...noFilter, text: '   ', hideRejected: false })), ['a', 'b', 'c']);
});

test('text matches title, indexer, quality and language case-insensitively', () => {
  assert.deepEqual(ids(filterReleases(rows, { ...noFilter, text: 'THIRD', hideRejected: false })), ['c']);
  assert.deepEqual(ids(filterReleases(rows, { ...noFilter, text: 'drunken', hideRejected: false })), ['b']);
  assert.deepEqual(ids(filterReleases(rows, { ...noFilter, text: 'bluray', hideRejected: false })), ['c']);
  assert.deepEqual(ids(filterReleases(rows, { ...noFilter, text: 'german', hideRejected: false })), ['b', 'c']);
});

test('words are combined with AND across fields', () => {
  assert.deepEqual(ids(filterReleases(rows, { ...noFilter, text: 'nzbgeek german', hideRejected: false })), ['c']);
  assert.deepEqual(ids(filterReleases(rows, { ...noFilter, text: '  nzbgeek   1080p ', hideRejected: false })), ['a']);
  assert.deepEqual(ids(filterReleases(rows, { ...noFilter, text: 'nzbgeek drunken', hideRejected: false })), []);
});

test('hideRejected removes rejected rows', () => {
  assert.deepEqual(ids(filterReleases(rows, { ...noFilter, text: '', hideRejected: true })), ['a', 'c']);
  assert.deepEqual(ids(filterReleases(rows, { ...noFilter, text: 'german', hideRejected: true })), ['c']);
});

test('input is not modified', () => {
  const copy = [...rows];
  filterReleases(rows, { ...noFilter, text: 'a', hideRejected: true });
  assert.deepEqual(rows, copy);
});
