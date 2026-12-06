import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advancedOf, saveAdvanced } from './advanced.ts';

const store = (value: string | null) => ({ getItem: (_: string) => value });

test('the default is off', () => {
  assert.equal(advancedOf(store(null)), false);
  assert.equal(advancedOf(store('')), false);
  assert.equal(advancedOf(store('yes')), false);
});

test('true and false are read back', () => {
  assert.equal(advancedOf(store('true')), true);
  assert.equal(advancedOf(store('false')), false);
});

test('a storage that throws counts as off', () => {
  assert.equal(advancedOf({ getItem: () => { throw new Error('denied'); } }), false);
});

test('the value is saved under arrhub.advanced as text', () => {
  const seen: string[][] = [];
  saveAdvanced({ setItem: (k, v) => void seen.push([k, v]) }, true);
  saveAdvanced({ setItem: (k, v) => void seen.push([k, v]) }, false);
  assert.deepEqual(seen, [['arrhub.advanced', 'true'], ['arrhub.advanced', 'false']]);
});

test('a storage that throws on write is tolerated', () => {
  assert.doesNotThrow(() => saveAdvanced({ setItem: () => { throw new Error('full'); } }, true));
});

test('the key is read from arrhub.advanced', () => {
  let key = '';
  advancedOf({ getItem: (k) => { key = k; return null; } });
  assert.equal(key, 'arrhub.advanced');
});
