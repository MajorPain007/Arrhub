import { test } from 'node:test';
import assert from 'node:assert/strict';
import { movieFileRow, type MovieFileRecord } from './detail.ts';

const scores = new Map<number, number>([[1, 100], [2, -50]]);
const list = (f: MovieFileRecord, map?: Map<number, number>) => (movieFileRow(f, map) as unknown as { formatList: unknown }).formatList;

test('movieFileRow lists custom formats with profile scores', () => {
  assert.deepEqual(list({ id: 1, customFormats: [{ id: 2, name: 'B' }, { id: 1, name: 'A' }, { id: 9, name: 'Lost' }] }, scores), [
    { name: 'A', score: 100 },
    { name: 'B', score: -50 },
    { name: 'Lost', score: null },
  ]);
});

test('movieFileRow without scores map gives null scores', () => {
  assert.deepEqual(list({ id: 1, customFormats: [{ id: 1, name: 'A' }] }), [{ name: 'A', score: null }]);
});

test('movieFileRow of a file without customFormats has an empty formatList', () => {
  assert.deepEqual(list({ id: 1 }, scores), []);
});

test('movieFileRow keeps the existing formats string and score', () => {
  const row = movieFileRow({ id: 1, customFormats: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }], customFormatScore: -20 }, scores);
  assert.equal(row.formats, 'A, B');
  assert.equal(row.score, -20);
  assert.equal(movieFileRow({ id: 2 }).score, 0);
  assert.ok(Array.isArray((row as unknown as { formatList: unknown }).formatList));
});
