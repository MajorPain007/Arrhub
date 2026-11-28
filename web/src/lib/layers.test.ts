import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drop, mark, settle, want, type Layer } from './layers.ts';

const lit = (layers: Layer[]) => layers.filter((l) => l.on).map((l) => l.src);

test('a new picture starts hidden and shows once it has loaded', () => {
  let l = settle(want([], 'a'), 'a');
  assert.deepEqual(lit(l), []);
  l = settle(mark(l, 'a'), 'a');
  assert.deepEqual(lit(l), ['a']);
});

test('only the wanted picture is shown, the old one fades out at once', () => {
  let l = settle(mark(want([], 'a'), 'a'), 'a');
  l = settle(want(l, 'b'), 'b');
  assert.deepEqual(lit(l), []);
  l = settle(mark(l, 'b'), 'b');
  assert.deepEqual(lit(l), ['b']);
});

test('an empty wish hides every picture and the same picture comes back when wanted again', () => {
  let l = settle(mark(want([], 'a'), 'a'), 'a');
  l = settle(want(l, ''), '');
  assert.deepEqual(lit(l), []);
  l = settle(want(l, 'a'), 'a');
  assert.deepEqual(lit(l), ['a']);
});

test('a picture that fails never leaves a foreign picture on screen', () => {
  let l = settle(mark(want([], 'a'), 'a'), 'a');
  l = settle(want(l, 'b'), 'b');
  l = settle(drop(l, 'b'), 'b');
  assert.deepEqual(lit(l), []);
  assert.deepEqual(l.map((x) => x.src), ['a']);
});

test('a late load of a picture that is no longer wanted does not show it', () => {
  let l = settle(want(want([], 'a'), 'b'), 'b');
  l = settle(mark(l, 'a'), 'b');
  assert.deepEqual(lit(l), []);
});

test('at most three pictures are kept', () => {
  let l: Layer[] = [];
  for (const s of ['a', 'b', 'c', 'd', 'e']) l = want(l, s);
  assert.deepEqual(l.map((x) => x.src), ['c', 'd', 'e']);
});
