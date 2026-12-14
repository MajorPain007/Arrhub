import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderFor, orders } from './library.ts';
import { read } from '../testkit.ts';

test('the detail page loads the library list only when the kept order does not know the title', async () => {
  orders.clear();
  let loads = 0;
  const list = async () => (loads++, [{ id: 2, title: 'B' }, { id: 1, title: 'A' }]);
  assert.deepEqual(await orderFor('s', 1, list), [1, 2]);
  assert.deepEqual(await orderFor('s', 2, list), [1, 2]);
  assert.equal(loads, 1);
  assert.deepEqual(await orderFor('s', 3, async () => (loads++, [{ id: 3, title: 'C' }, { id: 1, title: 'A' }])), [1, 3]);
  assert.equal(loads, 2);
  assert.deepEqual(orders.get('s'), [1, 3]);
  await orderFor('r', 1, list);
  assert.equal(loads, 3);
});

test('the library keeps the order fresh and the detail page asks for it instead of loading the list each visit', () => {
  assert.match(read('pages/Library.svelte'), /orders\.set\(instance\.id, libraryOrder\(d\.items\)\);/);
  const detail = read('pages/Detail.svelte');
  assert.match(detail, /orderFor\(instance\.id, id, \(\) => request<\{ id: number; title: string \}\[\]>\('GET', libraryUrls\(type, instance\.id\)\.items, undefined, leave\.signal\)\)/);
  assert.doesNotMatch(detail, /libraryOrder/);
});

test('library titles sort with one shared collator, localeCompare with options took 280 ms for 10,000 titles', () => {
  const src = read('lib/library.ts');
  assert.doesNotMatch(src, /localeCompare/);
  assert.match(src, /const text = new Intl\.Collator\(undefined, \{ sensitivity: 'base' \}\)\.compare;/);
});
