import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dashboard = readFileSync(new URL('Dashboard.svelte', import.meta.url), 'utf8');

test('Coming up keeps a space between the series title and the episode', () => {
  assert.match(dashboard, /\{c\.title\}\s+\{#if c\.episode\}/);
  assert.doesNotMatch(dashboard, /\{#if c\.episode\}\s/, 'Svelte drops whitespace at the start of a block');
});
