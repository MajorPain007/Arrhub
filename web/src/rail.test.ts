import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rail = readFileSync(new URL('./components/AppRail.svelte', import.meta.url), 'utf8');

test('the overview entries stay in the rail inside an app', () => {
  const at = rail.indexOf('side.top');
  assert.ok(at > 0);
  const before = rail.slice(0, at);
  const open = before.lastIndexOf('{#if inApp}');
  const closed = Math.max(before.lastIndexOf('{:else}'), before.lastIndexOf('{/if}'));
  assert.ok(open === -1 || closed > open, 'side.top must not sit in the inApp branch');
  assert.doesNotMatch(rail, /<span class="label">Overview<\/span>/);
});
