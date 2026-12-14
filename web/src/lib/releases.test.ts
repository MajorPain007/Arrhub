import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageLabel, grabCall, releaseRows, releasesUrl, signedScore, sortReleases, type ReleaseRecord, type ReleaseRow, type ReleaseSort } from './releases.ts';

function rec(over: Partial<ReleaseRecord> = {}): ReleaseRecord {
  return { guid: 'g', indexerId: 1, title: 'T', size: 1, ageMinutes: 1, ...over };
}

function row(over: Partial<ReleaseRow> = {}): ReleaseRow {
  return { key: '1/g', guid: 'g', indexerId: 1, indexer: 'i', title: 't', quality: 'q', language: 'l', size: 1, ageMinutes: 1, age: '1 min', seeders: 1, leechers: 0, score: 0, rejected: false, rejections: [], ...over };
}

const ids = (rows: ReleaseRow[]) => rows.map((r) => r.guid);

test('releasesUrl asks for the releases of one episode', () => {
  assert.equal(releasesUrl('s', { kind: 'episode', id: 99 }), '/api/i/s/api/v3/release?episodeId=99');
});

test('releasesUrl asks for the releases of a season and accepts season 0', () => {
  assert.equal(releasesUrl('s', { kind: 'season', seriesId: 7, season: 3 }), '/api/i/s/api/v3/release?seriesId=7&seasonNumber=3');
  assert.equal(releasesUrl('s', { kind: 'season', seriesId: 7, season: 0 }), '/api/i/s/api/v3/release?seriesId=7&seasonNumber=0');
});

test('releasesUrl asks for the releases of a movie', () => {
  assert.equal(releasesUrl('r', { kind: 'movie', id: 5 }), '/api/i/r/api/v3/release?movieId=5');
});

test('releasesUrl encodes the instance id', () => {
  assert.equal(releasesUrl('a b/c', { kind: 'movie', id: 5 }), '/api/i/a%20b%2Fc/api/v3/release?movieId=5');
});

test('ageLabel counts minutes below one hour', () => {
  assert.equal(ageLabel(0), '0 min');
  assert.equal(ageLabel(59), '59 min');
});

test('ageLabel switches to hours at 60 minutes and rounds down', () => {
  assert.equal(ageLabel(60), '1 h');
  assert.equal(ageLabel(119), '1 h');
  assert.equal(ageLabel(1439), '23 h');
});

test('ageLabel switches to days at 1440 minutes and rounds down', () => {
  assert.equal(ageLabel(1440), '1 d');
  assert.equal(ageLabel(525599), '364 d');
});

test('ageLabel switches to years with one decimal at 525600 minutes', () => {
  assert.equal(ageLabel(525600), '1.0 y');
  assert.equal(ageLabel(1051200), '2.0 y');
  assert.equal(ageLabel(788400), '1.5 y');
});

test('releaseRows fills defaults for missing fields', () => {
  const [r] = releaseRows([rec({ guid: 'a', indexerId: 4, title: 'X', size: 10, ageMinutes: 90 })]);
  assert.equal(r.guid, 'a');
  assert.equal(r.indexerId, 4);
  assert.equal(r.indexer, '');
  assert.equal(r.title, 'X');
  assert.equal(r.quality, 'Unknown');
  assert.equal(r.language, '');
  assert.equal(r.size, 10);
  assert.equal(r.ageMinutes, 90);
  assert.equal(r.age, '1 h');
  assert.equal(r.seeders, null);
  assert.equal(r.leechers, null);
  assert.equal(r.score, 0);
  assert.equal(r.rejected, false);
  assert.deepEqual(r.rejections, []);
});

test('releaseRows reads indexer, quality, languages, peers, score and rejections', () => {
  const [r] = releaseRows([rec({
    indexer: 'NZBgeek',
    quality: { quality: { name: 'WEBDL-1080p' } },
    languages: [{ name: 'English' }, { name: 'German' }],
    seeders: 12,
    leechers: 3,
    customFormatScore: -50,
    rejected: true,
    rejections: ['Not an upgrade', 'Blocklisted'],
  })]);
  assert.equal(r.indexer, 'NZBgeek');
  assert.equal(r.quality, 'WEBDL-1080p');
  assert.equal(r.language, 'English, German');
  assert.equal(r.seeders, 12);
  assert.equal(r.leechers, 3);
  assert.equal(r.score, -50);
  assert.equal(r.rejected, true);
  assert.deepEqual(r.rejections, ['Not an upgrade', 'Blocklisted']);
});

test('releaseRows keeps zero seeders and leechers distinct from missing', () => {
  const [r] = releaseRows([rec({ seeders: 0, leechers: 0 })]);
  assert.equal(r.seeders, 0);
  assert.equal(r.leechers, 0);
});

test('releaseRows gives every row its own key, also when an indexer sends the same release twice', () => {
  const rows = releaseRows([rec({ guid: 'a', indexerId: 1 }), rec({ guid: 'a', indexerId: 1 }), rec({ guid: 'a', indexerId: 2 }), rec({ guid: 'a', indexerId: 1 })]);
  assert.deepEqual(rows.map((r) => r.key), ['1/a', '1/a#1', '2/a', '1/a#2']);
  assert.deepEqual(rows.map((r) => r.guid), ['a', 'a', 'a', 'a']);
});

test('releaseRows keeps the input order', () => {
  const a = rec({ guid: 'a' });
  const b = rec({ guid: 'b' });
  const rows = releaseRows([b, a]);
  assert.deepEqual(ids(rows), ['b', 'a']);
});

test('releaseRows does not change its input', () => {
  const a = rec({ guid: 'a', languages: [{ name: 'English' }] });
  const copy = structuredClone(a);
  releaseRows([a]);
  assert.deepEqual(a, copy);
});

test('sortReleases sorts text columns case-insensitively with natural numbers, both directions', () => {
  const keys: [ReleaseSort, 'title' | 'indexer' | 'quality' | 'language'][] = [['title', 'title'], ['indexer', 'indexer'], ['quality', 'quality'], ['language', 'language']];
  for (const [key, field] of keys) {
    const rows = [row({ guid: 'c', [field]: 'item 10' }), row({ guid: 'a', [field]: 'Item 2' }), row({ guid: 'b', [field]: 'item 3' })];
    assert.deepEqual(ids(sortReleases(rows, key, 'asc')), ['a', 'b', 'c'], `${key} asc`);
    assert.deepEqual(ids(sortReleases(rows, key, 'desc')), ['c', 'b', 'a'], `${key} desc`);
  }
});

test('sortReleases sorts size numerically, both directions', () => {
  const rows = [row({ guid: 'b', size: 900 }), row({ guid: 'a', size: 100 }), row({ guid: 'c', size: 10000 })];
  assert.deepEqual(ids(sortReleases(rows, 'size', 'asc')), ['a', 'b', 'c']);
  assert.deepEqual(ids(sortReleases(rows, 'size', 'desc')), ['c', 'b', 'a']);
});

test('sortReleases sorts score numerically including negatives, both directions', () => {
  const rows = [row({ guid: 'b', score: 0 }), row({ guid: 'a', score: -100 }), row({ guid: 'c', score: 250 })];
  assert.deepEqual(ids(sortReleases(rows, 'score', 'asc')), ['a', 'b', 'c']);
  assert.deepEqual(ids(sortReleases(rows, 'score', 'desc')), ['c', 'b', 'a']);
});

test('sortReleases sorts age by minutes, not by the label', () => {
  const rows = [row({ guid: 'b', ageMinutes: 90, age: '1 h' }), row({ guid: 'a', ageMinutes: 5, age: '5 min' }), row({ guid: 'c', ageMinutes: 3000, age: '2 d' })];
  assert.deepEqual(ids(sortReleases(rows, 'age', 'asc')), ['a', 'b', 'c']);
  assert.deepEqual(ids(sortReleases(rows, 'age', 'desc')), ['c', 'b', 'a']);
});

test('sortReleases sorts peers by seeders and treats missing seeders like -1', () => {
  const rows = [row({ guid: 'b', seeders: 0 }), row({ guid: 'n', seeders: null }), row({ guid: 'c', seeders: 40 }), row({ guid: 'a', seeders: 3 })];
  assert.deepEqual(ids(sortReleases(rows, 'peers', 'asc')), ['n', 'b', 'a', 'c']);
  assert.deepEqual(ids(sortReleases(rows, 'peers', 'desc')), ['c', 'a', 'b', 'n']);
});

test('sortReleases keeps the input order on ties, also when descending', () => {
  const rows = [row({ guid: 'x', score: 1 }), row({ guid: 'y', score: 1 }), row({ guid: 'z', score: 1 })];
  assert.deepEqual(ids(sortReleases(rows, 'score', 'asc')), ['x', 'y', 'z']);
  assert.deepEqual(ids(sortReleases(rows, 'score', 'desc')), ['x', 'y', 'z']);
  const peers = [row({ guid: 'p', seeders: null }), row({ guid: 'q', seeders: null })];
  assert.deepEqual(ids(sortReleases(peers, 'peers', 'desc')), ['p', 'q']);
});

test('sortReleases returns a new array and leaves the input unchanged', () => {
  const rows = [row({ guid: 'b', size: 2 }), row({ guid: 'a', size: 1 })];
  const out = sortReleases(rows, 'size', 'asc');
  assert.notEqual(out, rows);
  assert.deepEqual(ids(rows), ['b', 'a']);
});

test('grabCall posts guid, indexer and the search target like the apps own interface', () => {
  const r = row({ guid: 'a', indexerId: 4, rejected: false });
  const call = grabCall('s', r, { kind: 'episode', id: 99 });
  assert.equal(call.method, 'POST');
  assert.equal(call.path, '/api/i/s/api/v3/release');
  assert.deepEqual(call.body, { guid: 'a', indexerId: 4, episodeId: 99 });
});

test('grabCall carries series and season for a season search and the movie id for a movie', () => {
  const r = row({ guid: 'a', indexerId: 4 });
  assert.deepEqual(grabCall('s', r, { kind: 'season', seriesId: 7, season: 0 }).body, { guid: 'a', indexerId: 4, seriesId: 7, seasonNumber: 0 });
  assert.deepEqual(grabCall('s', r, { kind: 'movie', id: 5 }).body, { guid: 'a', indexerId: 4, movieId: 5 });
});

test('grabCall sends the same body for rejected releases and never an override', () => {
  const r = row({ guid: 'a', indexerId: 4, rejected: true });
  assert.deepEqual(grabCall('s', r, { kind: 'movie', id: 5 }).body, { guid: 'a', indexerId: 4, movieId: 5 });
});

test('ageLabel rounds fractional minutes down', () => {
  assert.equal(ageLabel(37.4833333), '37 min');
  assert.equal(ageLabel(59.6), '59 min');
});

test('scores carry a sign like Sonarr, zero only with custom formats', () => {
  assert.equal(signedScore(40, 2), '+40');
  assert.equal(signedScore(-10, 1), '-10');
  assert.equal(signedScore(0, 1), '+0');
  assert.equal(signedScore(0, 0), '');
});
