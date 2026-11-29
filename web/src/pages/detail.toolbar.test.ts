import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('Detail.svelte', import.meta.url), 'utf8');

test('Detail builds its buttons from detailActions in the shared Toolbar', () => {
  assert.ok(src.includes('detailActions('));
  assert.match(src, /import\s+Toolbar\s+from\s+['"]\.\.\/components\/Toolbar\.svelte['"]/);
});

test('Detail no longer has the old releases list', () => {
  assert.ok(!src.includes('class="releases"'));
});

test('Detail uses no browser popups', () => {
  assert.ok(!/\bconfirm\(/.test(src));
  assert.ok(!/\balert\(/.test(src));
});
