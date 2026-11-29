import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onDashboard } from './instances.ts';

type Row = { id: string; hideDashboard?: boolean };

test('only entries that are not hidden stay on the dashboard, in the same order', () => {
  const list: Row[] = [
    { id: 'a' },
    { id: 'b', hideDashboard: true },
    { id: 'c', hideDashboard: false },
    { id: 'd', hideDashboard: true },
    { id: 'e' },
  ];
  assert.deepEqual(onDashboard(list).map((i) => i.id), ['a', 'c', 'e']);
});

test('the input list is not changed and a new list is returned', () => {
  const list: Row[] = [{ id: 'a', hideDashboard: true }, { id: 'b' }];
  const copy = structuredClone(list);
  const out = onDashboard(list);
  assert.deepEqual(list, copy);
  assert.notEqual(out, list);
});

test('an empty list and a list without hidden entries stay as they are', () => {
  assert.deepEqual(onDashboard([]), []);
  const all: Row[] = [{ id: 'a' }, { id: 'b', hideDashboard: false }];
  assert.deepEqual(onDashboard(all), all);
});

test('a list where everything is hidden becomes empty', () => {
  assert.deepEqual(onDashboard([{ id: 'a', hideDashboard: true }]), []);
});
