import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocklistAllIds } from './blocklist.ts';

const base = '/api/i/sonarr/api/v3';

test('all ids are collected page by page until the total is reached', async () => {
  const urls: string[] = [];
  const pages = [{ records: [{ id: 1 }, { id: 2 }], totalRecords: 5 }, { records: [{ id: 3 }, { id: 4 }], totalRecords: 5 }, { records: [{ id: 5 }], totalRecords: 5 }];
  const ids = await blocklistAllIds(async (u) => (urls.push(u), pages[urls.length - 1]), base);
  assert.deepEqual(ids, [1, 2, 3, 4, 5]);
  assert.equal(urls.length, 3);
  assert.match(urls[2], /page=3&pageSize=1000/);
});

test('a list that grew since it was shown is still fully collected', async () => {
  let call = 0;
  const ids = await blocklistAllIds(async () => (++call === 1 ? { records: [{ id: 1 }], totalRecords: 2 } : { records: [{ id: 2 }], totalRecords: 2 }), base);
  assert.deepEqual(ids, [1, 2]);
});

test('an empty page ends the loop', async () => {
  let call = 0;
  const ids = await blocklistAllIds(async () => (++call === 1 ? { records: [{ id: 1 }], totalRecords: 9 } : { records: [], totalRecords: 9 }), base);
  assert.deepEqual(ids, [1]);
  assert.equal(call, 2);
});
