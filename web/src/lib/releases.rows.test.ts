import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as releases from './releases.ts';

const scores = new Map<number, number>([[1, 100], [2, -50], [3, 0]]);
const rows = (list: Parameters<typeof releases.formatRows>[0], map = scores) => releases.formatRows(list, map);

test('formatRows maps ids to profile scores', () => {
  assert.deepEqual(rows([{ id: 1, name: 'A' }, { id: 2, name: 'B' }]), [
    { name: 'A', score: 100 },
    { name: 'B', score: -50 },
  ]);
});

test('formatRows gives null for ids without a profile entry and for missing ids', () => {
  assert.deepEqual(rows([{ id: 99, name: 'Unknown' }, { name: 'NoId' }]), [
    { name: 'NoId', score: null },
    { name: 'Unknown', score: null },
  ]);
});

test('formatRows drops entries without a name', () => {
  assert.deepEqual(rows([{ id: 1 }, { id: 2, name: '' }, { id: 3, name: 'Zero' }]), [{ name: 'Zero', score: 0 }]);
});

test('formatRows copes with undefined and empty lists', () => {
  assert.deepEqual(rows(undefined), []);
  assert.deepEqual(rows([]), []);
});

test('formatRows sorts by score descending, null last, ties by name', () => {
  const out = rows([
    { id: 2, name: 'Neg' },
    { id: 99, name: 'Aaa' },
    { id: 3, name: 'Zero' },
    { id: 1, name: 'Top' },
    { id: 1, name: 'Also top' },
  ]);
  assert.deepEqual(out.map((f) => f.name), ['Also top', 'Top', 'Zero', 'Neg', 'Aaa']);
});

test('formatRows does not change its input', () => {
  const input = [{ id: 2, name: 'B' }, { id: 1, name: 'A' }];
  const copy = structuredClone(input);
  rows(input);
  assert.deepEqual(input, copy);
});

test('formatsTip accepts any object with formats', () => {
  assert.equal(releases.formatsTip({ formats: rows([{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 99, name: 'C' }]) }), 'A: +100\nB: -50\nC');
  assert.equal(releases.formatsTip({ formats: rows([]) }), 'No custom formats');
});

test('releaseRows still builds formats like formatRows', () => {
  const [row] = releases.releaseRows([{ guid: 'g', indexerId: 1, title: 't', size: 1, ageMinutes: 1, customFormatScore: -20, customFormats: [{ id: 2, name: 'B' }, { id: 1, name: 'A' }, { id: 7, name: 'Q' }, { name: '' }] }], scores);
  assert.deepEqual(row.formats, rows([{ id: 2, name: 'B' }, { id: 1, name: 'A' }, { id: 7, name: 'Q' }]));
  assert.equal(row.score, -20);
});
