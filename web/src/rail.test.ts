import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rail = readFileSync(new URL('./components/AppRail.svelte', import.meta.url), 'utf8');

function openBlocks(text: string): number {
  let depth = 0;
  for (const m of text.matchAll(/\{(#if|\/if|#each|\/each)\b/g)) depth += m[1].startsWith('#') ? 1 : -1;
  return depth;
}

test('the overview entries stay in the rail inside an app', () => {
  const at = rail.indexOf('{#each side.top');
  assert.ok(at > 0);
  assert.equal(openBlocks(rail.slice(0, at)), 0, 'side.top must not sit inside an if or each block');
  assert.doesNotMatch(rail.slice(0, at), /\{:else\}/);
  assert.doesNotMatch(rail, /<span class="label">Overview<\/span>/);
});

test('the overview entries carry their label in the narrow rail too', () => {
  assert.match(rail, /\{@render entry\(e, true\)\}/);
  assert.match(rail, /class:hide=\{!wide && !spelled\}/);
});
