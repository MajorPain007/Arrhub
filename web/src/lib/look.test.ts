import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLook, DEFAULT_LOOK, LOOKS, lookOf, saveLook } from './look.ts';

const storage = (value: string | null) => ({ getItem: () => value });
const broken = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
};

test('without a choice arrhub keeps its own look', () => {
  assert.equal(DEFAULT_LOOK, 'arrhub');
  assert.equal(lookOf(storage(null)), 'arrhub');
  assert.equal(lookOf(storage('something')), 'arrhub');
  assert.equal(lookOf(broken), 'arrhub');
});

test('a stored look is kept', () => {
  for (const l of LOOKS) assert.equal(lookOf(storage(l)), l);
});

test('saving writes the look and survives blocked storage', () => {
  const written: string[][] = [];
  saveLook({ setItem: (k, v) => void written.push([k, v]) }, 'arr');
  assert.deepEqual(written, [['arrhub.look', 'arr']]);
  assert.doesNotThrow(() => saveLook(broken, 'arr'));
});

test('only the arr look marks the page', () => {
  const root = { dataset: {} as Record<string, string | undefined> };
  applyLook(root, 'arr');
  assert.equal(root.dataset.look, 'arr');
  applyLook(root, 'arrhub');
  assert.ok(!('look' in root.dataset));
});
