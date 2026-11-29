import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from '../testkit.ts';

test('the detail banner uses the original fanart and never fanart-1280', () => {
  const s = read('./pages/Detail.svelte');
  const b = s.match(/<Backdrop[^>]*>/g) ?? [];
  assert.ok(b.length > 0);
  for (const t of b) {
    assert.ok(!t.includes('fanart-1280'));
    assert.match(t, /heroUrl/);
  }
  assert.ok(!s.includes('fanart-1280'));
});
