import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releaseRows, scoresOf, formatsTip, type ReleaseRecord } from './releases.ts';

const rec = (customFormats?: { id?: number; name?: string }[]): ReleaseRecord => ({ guid: 'g', indexerId: 1, title: 'T', size: 1, ageMinutes: 5, customFormats });

test('formats are sorted by score descending with known scores first', () => {
  const scores = new Map([[1, 10], [2, 50], [3, -10]]);
  const [row] = releaseRows([rec([{ id: 1, name: 'B' }, { id: 9, name: 'Z' }, { id: 3, name: 'C' }, { id: 2, name: 'A' }, { id: 8, name: 'Y' }])], scores);
  assert.deepEqual(row.formats, [
    { name: 'A', score: 50 },
    { name: 'B', score: 10 },
    { name: 'C', score: -10 },
    { name: 'Y', score: null },
    { name: 'Z', score: null },
  ]);
});

test('without a map all scores are null and sorted by name', () => {
  const [row] = releaseRows([rec([{ id: 1, name: 'b' }, { id: 2, name: 'a' }])]);
  assert.deepEqual(row.formats, [{ name: 'a', score: null }, { name: 'b', score: null }]);
});

test('a missing customFormats gives an empty list', () => {
  assert.deepEqual(releaseRows([rec()])[0].formats, []);
  assert.deepEqual(releaseRows([rec([])], new Map())[0].formats, []);
});

test('entries without a name are dropped', () => {
  const [row] = releaseRows([rec([{ id: 1 }, { id: 2, name: '' }, { id: 3, name: 'Ok' }])], new Map([[3, 5]]));
  assert.deepEqual(row.formats, [{ name: 'Ok', score: 5 }]);
});

test('an entry without id has a null score', () => {
  const [row] = releaseRows([rec([{ name: 'NoId' }])], new Map([[1, 5]]));
  assert.deepEqual(row.formats, [{ name: 'NoId', score: null }]);
});

test('a score of zero is known and sorts between positive and negative', () => {
  const [row] = releaseRows([rec([{ id: 1, name: 'N' }, { id: 2, name: 'Z' }, { id: 3, name: 'P' }])], new Map([[1, -1], [2, 0], [3, 1]]));
  assert.deepEqual(row.formats.map((f) => f.name), ['P', 'Z', 'N']);
  assert.equal(row.formats[1].score, 0);
});

test('scoresOf maps format ids to scores', () => {
  const m = scoresOf({ formatItems: [{ format: 1, score: 10 }, { format: 2, score: -5 }] });
  assert.equal(m.get(1), 10);
  assert.equal(m.get(2), -5);
  assert.equal(m.size, 2);
});

test('scoresOf tolerates a missing profile or items', () => {
  assert.equal(scoresOf(undefined).size, 0);
  assert.equal(scoresOf({}).size, 0);
});

test('formatsTip prints one line per format', () => {
  const [row] = releaseRows([rec([{ id: 1, name: 'Up' }, { id: 2, name: 'Down' }, { id: 3, name: 'Zero' }, { id: 4, name: 'Unknown' }])], new Map([[1, 50], [2, -10], [3, 0]]));
  assert.equal(formatsTip(row), 'Up: +50\nZero: 0\nDown: -10\nUnknown');
});

test('formatsTip without formats', () => {
  assert.equal(formatsTip(releaseRows([rec()])[0]), 'No custom formats');
});
