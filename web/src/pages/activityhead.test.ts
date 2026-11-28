import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as lib from '../lib/library.ts';

const src = readFileSync(new URL('Activity.svelte', import.meta.url), 'utf8');

test('Activity takes the head and the poster row from the overview', () => {
  assert.match(src, /\/api\/overview/);
});

test('Activity no longer loads all libraries for the newest titles', () => {
  for (const gone of ['loadLists', 'newest(', 'addedStatus']) assert.ok(!src.includes(gone), gone);
});

test('library.ts no longer exports newest and addedStatus but keeps loadLists and latestHead', () => {
  assert.ok(!('newest' in lib));
  assert.ok(!('addedStatus' in lib));
  assert.equal(typeof lib.loadLists, 'function');
  assert.equal(typeof lib.latestHead, 'function');
});
