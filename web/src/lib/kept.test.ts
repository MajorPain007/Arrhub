import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keptLimit, keptThenFresh } from './kept.ts';

function later<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test('shows the kept value synchronously, before fetch resolves', async () => {
  const store = new Map<string, string>([['a', 'old']]);
  const shown: string[] = [];
  const pending = later<string>();
  const run = keptThenFresh(store, 'a', () => pending.promise, (v) => shown.push(v));
  assert.deepEqual(shown, ['old']);
  pending.resolve('new');
  await run;
});

test('then stores and shows the fresh value', async () => {
  const store = new Map<string, string>([['a', 'old']]);
  const shown: string[] = [];
  await keptThenFresh(store, 'a', async () => 'new', (v) => shown.push(v));
  assert.deepEqual(shown, ['old', 'new']);
  assert.equal(store.get('a'), 'new');
});

test('shows only the fresh value when nothing is kept', async () => {
  const store = new Map<string, string>();
  const shown: string[] = [];
  let fetched = 0;
  await keptThenFresh(store, 'a', async () => (fetched++, 'new'), (v) => shown.push(v));
  assert.deepEqual(shown, ['new']);
  assert.equal(fetched, 1);
  assert.equal(store.get('a'), 'new');
});

test('calls fetch after showing the kept value', async () => {
  const store = new Map<string, number>([['a', 1]]);
  const order: string[] = [];
  await keptThenFresh(store, 'a', async () => (order.push('fetch'), 2), () => order.push('show'));
  assert.deepEqual(order, ['show', 'fetch', 'show']);
});

test('rejects when fetch throws, keeps the old value and shows nothing more', async () => {
  const store = new Map<string, string>([['a', 'old']]);
  const shown: string[] = [];
  await assert.rejects(
    keptThenFresh(store, 'a', async () => { throw new Error('down'); }, (v) => shown.push(v)),
    /down/,
  );
  assert.deepEqual(shown, ['old']);
  assert.equal(store.get('a'), 'old');
});

test('rejects without any show call when nothing is kept and fetch throws', async () => {
  const store = new Map<string, string>();
  const shown: string[] = [];
  await assert.rejects(keptThenFresh(store, 'a', async () => { throw new Error('down'); }, (v) => shown.push(v)), /down/);
  assert.deepEqual(shown, []);
  assert.equal(store.has('a'), false);
});

test('keys are separate', async () => {
  const store = new Map<string, string>([['a', 'for a']]);
  const shown: string[] = [];
  await keptThenFresh(store, 'b', async () => 'fresh b', (v) => shown.push(v));
  assert.deepEqual(shown, ['fresh b']);
  assert.equal(store.get('a'), 'for a');
  assert.equal(store.get('b'), 'fresh b');
});

test('a kept falsy value is still shown', async () => {
  const store = new Map<string, number>([['a', 0]]);
  const shown: number[] = [];
  await keptThenFresh(store, 'a', async () => 5, (v) => shown.push(v));
  assert.deepEqual(shown, [0, 5]);
});

test('keeps at most keptLimit answers and forgets the one used longest ago', async () => {
  const store = new Map<string, number>();
  for (let n = 0; n < keptLimit; n++) await keptThenFresh(store, `p${n}`, async () => n, () => {});
  await keptThenFresh(store, 'p0', async () => 0, () => {});
  await keptThenFresh(store, 'new', async () => 99, () => {});
  assert.equal(store.size, keptLimit);
  assert.ok(store.has('p0'));
  assert.ok(!store.has('p1'));
  assert.equal(store.get('new'), 99);
});
