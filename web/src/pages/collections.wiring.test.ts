import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('the shell opens Collections and Discover', () => {
  const shell = read('Shell.svelte');
  assert.match(shell, /<Collections/);
  assert.match(shell, /<Discover/);
});

test('Collections edits through the collection call and adds missing movies in the Add dialog', () => {
  const page = read('pages/Collections.svelte');
  assert.match(page, /\bcollectionEditCall\b/);
  assert.match(page, /\bcollectionSearchCall\b/);
  assert.match(page, /<AddDialog/);
  assert.match(page, /<ConfirmDialog/);
});

test('Discover and Add share the result list and the Add dialog', () => {
  const discover = read('pages/Discover.svelte');
  assert.match(discover, /<ResultList/);
  assert.match(discover, /<AddDialog/);
  assert.match(read('pages/Add.svelte'), /<ResultList/);
});
