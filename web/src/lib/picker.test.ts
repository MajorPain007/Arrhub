import { test } from 'node:test';
import assert from 'node:assert/strict';
import { picker } from './picker.ts';

const shown = [5, 3, 9, 1];

test('a click adds one row and a second click removes it', () => {
  const pick = picker<number>();
  assert.deepEqual(pick([], shown, 3, false), [3]);
  assert.deepEqual(pick([3], shown, 3, false), []);
});

test('Shift selects every row from the last one in the shown order, both ways', () => {
  const pick = picker<number>();
  assert.deepEqual(pick([], shown, 3, false), [3]);
  assert.deepEqual(pick([3], shown, 1, true), [3, 9, 1]);
  assert.deepEqual(pick([3, 9, 1], shown, 5, true), [5, 3, 9, 1]);
});

test('Shift on a selected row clears the range', () => {
  const pick = picker<number>();
  pick([5, 3, 9], shown, 1, false);
  assert.deepEqual(pick([5, 3, 9, 1], shown, 3, true), [5]);
});

test('Shift without an earlier click or with a row that is gone picks one row', () => {
  const pick = picker<number>();
  assert.deepEqual(pick([], shown, 9, true), [9]);
  assert.deepEqual(pick([9], [3, 1], 1, true), [9, 1]);
});
