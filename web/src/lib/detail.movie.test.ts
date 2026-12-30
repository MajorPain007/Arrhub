import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creditRows, creditsUrl, extraFilesUrl, extraRows, movieFileRow } from './detail.ts';

test('credit and extra file urls carry the movie id and the encoded instance', () => {
  assert.equal(creditsUrl('s', 5), '/api/i/s/api/v3/credit?movieId=5');
  assert.equal(extraFilesUrl('s', 5), '/api/i/s/api/v3/extrafile?movieId=5');
  assert.equal(creditsUrl('a b', 1), '/api/i/a%20b/api/v3/credit?movieId=1');
  assert.equal(extraFilesUrl('a/b', 2), '/api/i/a%2Fb/api/v3/extrafile?movieId=2');
});

test('cast is ordered by order with missing orders last and crew keeps its order', () => {
  const rows = creditRows([
    { personName: 'C', personTmdbId: 1, character: 'Third', type: 'cast', order: 2 },
    { personName: 'X', personTmdbId: 2, character: 'Nobody', type: 'cast' },
    { personName: 'A', personTmdbId: 3, character: 'First', type: 'cast', order: 0 },
    { personName: 'Y', personTmdbId: 4, type: 'cast' },
    { personName: 'Z', personTmdbId: 5, job: 'Director', department: 'Directing', type: 'crew' },
    { personName: 'W', personTmdbId: 6, department: 'Sound', type: 'crew' },
    { personName: 'V', personTmdbId: 7, type: 'crew' },
    { personName: 'B', personTmdbId: 8, character: 'Second', type: 'cast', order: 1 },
  ]);
  assert.deepEqual(rows.cast, [
    { name: 'A', photo: '', role: 'First', tmdbId: 3 },
    { name: 'B', photo: '', role: 'Second', tmdbId: 8 },
    { name: 'C', photo: '', role: 'Third', tmdbId: 1 },
    { name: 'X', photo: '', role: 'Nobody', tmdbId: 2 },
    { name: 'Y', photo: '', role: '', tmdbId: 4 },
  ]);
  assert.deepEqual(rows.crew, [
    { name: 'Z', photo: '', role: 'Director', tmdbId: 5 },
    { name: 'W', photo: '', role: 'Sound', tmdbId: 6 },
    { name: 'V', photo: '', role: '', tmdbId: 7 },
  ]);
});

test('credits of other types and with empty names are dropped', () => {
  assert.deepEqual(creditRows([]), { cast: [], crew: [] });
  assert.deepEqual(
    creditRows([
      { personName: 'A', personTmdbId: 3, type: 'guest' },
      { personName: '', character: 'Ghost', type: 'cast', order: 0 },
      { personName: '', job: 'Editor', type: 'crew' },
      { personName: 'B', personTmdbId: 8, character: 'Hero', type: 'cast', order: 1 },
    ]),
    { cast: [{ name: 'B', photo: '', role: 'Hero', tmdbId: 8 }], crew: [] },
  );
});

test('a movie file row flattens quality, languages, formats and media info', () => {
  const row = movieFileRow({
    id: 3,
    relativePath: 'Movie (2020).mkv',
    path: '/data/Movie (2020)/Movie (2020).mkv',
    size: 1234,
    quality: { quality: { name: 'Bluray-1080p' } },
    languages: [{ name: 'English' }, { name: 'German' }],
    customFormats: [{ name: 'HDR' }, { name: 'Atmos' }],
    customFormatScore: 150,
    mediaInfo: { videoCodec: 'x265', resolution: '1920x1080' },
  });
  assert.deepEqual(row, {
    id: 3,
    path: 'Movie (2020).mkv',
    media: row.media,
    languages: 'English, German',
    quality: 'Bluray-1080p',
    formats: 'HDR, Atmos',
    formatList: [{ name: 'Atmos', score: null }, { name: 'HDR', score: null }],
    score: 150,
    size: 1234,
  });
  assert.equal(typeof row.media, 'string');
  assert.ok(row.media.length > 0);
});

test('a movie file row falls back to the full path and to defaults', () => {
  assert.deepEqual(movieFileRow({ id: 1, path: '/data/a.mkv' }), { id: 1, path: '/data/a.mkv', media: '', languages: '', quality: 'Unknown', formats: '', formatList: [], score: 0, size: 0 });
  assert.deepEqual(movieFileRow({ id: 2 }), { id: 2, path: '', media: '', languages: '', quality: 'Unknown', formats: '', formatList: [], score: 0, size: 0 });
});

test('extra rows name the file and map the type case-insensitively in the given order', () => {
  assert.deepEqual(
    extraRows([
      { id: 1, type: 'subtitle', relativePath: 'a.en.srt' },
      { id: 2, type: 'AUDIO', relativePath: 'a.flac' },
      { id: 3, type: 'Metadata', relativePath: 'a.nfo' },
      { id: 4, type: 'other', relativePath: 'a.txt' },
      { id: 5 },
    ]),
    [
      { id: 1, name: 'a.en.srt', type: 'Subtitle' },
      { id: 2, name: 'a.flac', type: 'Audio' },
      { id: 3, name: 'a.nfo', type: 'Metadata' },
      { id: 4, name: 'a.txt', type: 'Other' },
      { id: 5, name: '', type: 'Other' },
    ],
  );
});
