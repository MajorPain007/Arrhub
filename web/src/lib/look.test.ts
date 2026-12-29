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

test('without a choice arrhub looks like the originals', () => {
  assert.equal(DEFAULT_LOOK, 'arr');
  assert.equal(lookOf(storage(null)), 'arr');
  assert.equal(lookOf(storage('something')), 'arr');
  assert.equal(lookOf(broken), 'arr');
});

test('a stored look is kept', () => {
  for (const l of LOOKS) assert.equal(lookOf(storage(l)), l);
});

test('saving writes the look and survives blocked storage', () => {
  const written: string[][] = [];
  saveLook({ setItem: (k, v) => void written.push([k, v]) }, 'glass');
  assert.deepEqual(written, [['arrhub.look', 'glass']]);
  assert.doesNotThrow(() => saveLook(broken, 'arr'));
});

test('the page always carries its look', () => {
  const root = { dataset: {} as Record<string, string | undefined> };
  applyLook(root, 'arr');
  assert.equal(root.dataset.look, 'arr');
  applyLook(root, 'glass');
  assert.equal(root.dataset.look, 'glass');
});
