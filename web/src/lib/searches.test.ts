import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maxSearches, canStart, addSearch, finishSearch, failSearch, removeSearch, searchError, doneText, pillText, type SearchEntry } from './searches.ts';
import type { ReleaseRow } from './releases.ts';

const entry = (id: number, state: SearchEntry['state'] = 'running', title = `T${id}`): SearchEntry => ({
  id,
  instance: 'main',
  type: 'sonarr',
  target: { kind: 'episode', id },
  title,
  state,
  rows: [],
  error: '',
});

const release = (guid: string) => ({ guid }) as ReleaseRow;
const ids = (l: SearchEntry[]) => l.map((e) => e.id);

test('maxSearches is 5', () => {
  assert.equal(maxSearches, 5);
});

test('canStart', () => {
  assert.equal(canStart([]), true);
  assert.equal(canStart([1, 2, 3, 4].map((i) => entry(i))), true);
  assert.equal(canStart([1, 2, 3, 4, 5].map((i) => entry(i))), false);
  assert.equal(canStart([entry(1), entry(2), entry(3), entry(4), entry(5, 'done')]), true);
  assert.equal(canStart([entry(1), entry(2), entry(3), entry(4), entry(5, 'error')]), true);
});

test('addSearch appends without changing the input', () => {
  const list = [entry(1), entry(2)];
  const next = addSearch(list, entry(3));
  assert.deepEqual(ids(next), [1, 2, 3]);
  assert.deepEqual(ids(list), [1, 2]);
});

test('addSearch drops the oldest finished entry beyond the limit', () => {
  const list = [entry(1), entry(2, 'done'), entry(3, 'error'), entry(4), entry(5)];
  assert.deepEqual(ids(addSearch(list, entry(6))), [1, 3, 4, 5, 6]);
});

test('addSearch never drops running entries', () => {
  const list = [1, 2, 3, 4, 5].map((i) => entry(i));
  assert.deepEqual(ids(addSearch(list, entry(6))), [1, 2, 3, 4, 5, 6]);
});

test('finishSearch sets state and rows', () => {
  const list = [entry(1), entry(2)];
  const rows = [release('x')];
  const next = finishSearch(list, 2, rows);
  assert.equal(next[1].state, 'done');
  assert.deepEqual(next[1].rows, rows);
  assert.equal(next[0].state, 'running');
  assert.equal(list[1].state, 'running');
});

test('failSearch sets state and error', () => {
  const list = [entry(1), entry(2)];
  const next = failSearch(list, 1, 'boom');
  assert.equal(next[0].state, 'error');
  assert.equal(next[0].error, 'boom');
  assert.equal(list[0].state, 'running');
  assert.equal(list[0].error, '');
});

test('removeSearch removes by id', () => {
  const list = [entry(1), entry(2)];
  assert.deepEqual(ids(removeSearch(list, 1)), [2]);
  assert.deepEqual(ids(list), [1, 2]);
});

test('unknown id changes nothing', () => {
  const list = [entry(1)];
  assert.deepEqual(finishSearch(list, 9, []), list);
  assert.deepEqual(failSearch(list, 9, 'x'), list);
  assert.deepEqual(removeSearch(list, 9), list);
});

test('searchError rewrites only the 502 timeout', () => {
  assert.equal(searchError({ status: 502, message: 'upstream: no answer in time' }, 15 * 60_000), 'The indexers did not answer within 15 minutes');
  assert.equal(searchError({ status: 502, message: 'upstream: no answer in time' }, 10_000), 'upstream: no answer in time');
  assert.equal(searchError({ status: 500, message: 'no answer in time' }, 15 * 60_000), 'no answer in time');
  assert.equal(searchError({ status: 502, message: 'bad gateway' }, 15 * 60_000), 'bad gateway');
  assert.equal(searchError({ message: 'no answer in time' }, 15 * 60_000), 'no answer in time');
});

test('doneText', () => {
  const d = (n: number) => ({ ...entry(1, 'done', 'Show'), rows: Array.from({ length: n }, (_, i) => release(String(i))) });
  assert.equal(doneText(d(0)), 'Search for Show done – 0 releases');
  assert.equal(doneText(d(1)), 'Search for Show done – 1 release');
  assert.equal(doneText(d(12)), 'Search for Show done – 12 releases');
});

test('pillText', () => {
  assert.equal(pillText(entry(1, 'running', 'Show')), 'Show');
  assert.equal(pillText({ ...entry(1, 'done', 'Show'), rows: [release('a'), release('b')] }), 'Show · 2');
  assert.equal(pillText(entry(1, 'error', 'Show')), 'Show · failed');
});
