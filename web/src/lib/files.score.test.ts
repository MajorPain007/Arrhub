import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as files from './files.ts';
import type { FileRecord } from './files.ts';

const rec = (o: Partial<FileRecord> & { id: number }): FileRecord => ({ seasonNumber: 1, relativePath: `f${o.id}.mkv`, path: `/tv/f${o.id}.mkv`, size: 100, ...o });
const scores = new Map<number, number>([[1, 100], [2, -50]]);

test('fileRows takes the score from customFormatScore', () => {
  const rows = files.fileRows([rec({ id: 1, customFormatScore: 250 }), rec({ id: 2, customFormatScore: -30 })]);
  assert.deepEqual(rows.map((r) => (r as unknown as { score: number }).score), [250, -30]);
});

test('fileRows uses score 0 and no formats when fields are missing', () => {
  const [row] = files.fileRows([rec({ id: 1 })]) as unknown as { score: number; formats: unknown[] }[];
  assert.equal(row.score, 0);
  assert.deepEqual(row.formats, []);
});

test('fileRows resolves custom formats against the profile scores', () => {
  const [row] = files.fileRows([rec({ id: 1, customFormats: [{ id: 2, name: 'B' }, { id: 1, name: 'A' }, { id: 9, name: 'Lost' }, { id: 1 }] })], undefined, [], scores) as unknown as { formats: unknown[] }[];
  assert.deepEqual(row.formats, [
    { name: 'A', score: 100 },
    { name: 'B', score: -50 },
    { name: 'Lost', score: null },
  ]);
});

test('fileRows without scores map gives null scores for every format', () => {
  const [row] = files.fileRows([rec({ id: 1, customFormats: [{ id: 1, name: 'A' }] })]) as unknown as { formats: unknown[] }[];
  assert.deepEqual(row.formats, [{ name: 'A', score: null }]);
});

const row = (id: number, score: number) => ({ ...files.fileRows([rec({ id, customFormatScore: score })])[0] });

test('sortByScore sorts ascending and descending including negative scores', () => {
  const rows = [row(1, 10), row(2, -5), row(3, 0)];
  assert.deepEqual(files.sortByScore(rows, 'asc').map((r) => r.id), [2, 3, 1]);
  assert.deepEqual(files.sortByScore(rows, 'desc').map((r) => r.id), [1, 3, 2]);
});

test('sortByScore keeps input order for equal scores in both directions', () => {
  const rows = [row(5, 1), row(3, 1), row(4, 2), row(1, 1)];
  assert.deepEqual(files.sortByScore(rows, 'asc').map((r) => r.id), [5, 3, 1, 4]);
  assert.deepEqual(files.sortByScore(rows, 'desc').map((r) => r.id), [4, 5, 3, 1]);
});

test('sortByScore returns a copy and leaves the input untouched', () => {
  const rows = [row(1, 10), row(2, -5)];
  const out = files.sortByScore(rows, 'asc');
  assert.notEqual(out, rows);
  assert.deepEqual(rows.map((r) => r.id), [1, 2]);
  assert.deepEqual(files.sortByScore([], 'desc'), []);
});
