import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markupOf, read } from './testkit.ts';

const src = read('components/SearchBox.svelte');
const script = src.slice(0, src.indexOf('</script>'));

test('the magnifier button has a bound reference', () => {
  const m = markupOf(src);
  const tag = m.match(/<button[^>]*class="[^"]*\blupe\b[^"]*"[^>]*>/)?.[0] ?? '';
  const ref = tag.match(/bind:this=\{(\w+)\}/)?.[1];
  assert.ok(ref, 'the lupe button needs bind:this');
  assert.match(script, new RegExp(`let\\s+${ref}\\b[^;]*\\$state`));
});

test('closing the search with Escape returns focus to the magnifier button', () => {
  const m = markupOf(src);
  const tag = m.match(/<button[^>]*class="[^"]*\blupe\b[^"]*"[^>]*>/)?.[0] ?? '';
  const ref = tag.match(/bind:this=\{(\w+)\}/)?.[1] ?? '__missing__';
  const at = script.indexOf("e.key === 'Escape'");
  assert.ok(at >= 0);
  const branch = script.slice(at, at + 400);
  const closes = /close\(\)|open\s*=\s*false/.test(branch);
  assert.ok(closes);
  const closeFn = script.slice(script.indexOf('function close()'), script.indexOf('function keydown'));
  const focusesLupe = new RegExp(`${ref}\\??\\.focus\\(\\)`);
  assert.ok(focusesLupe.test(branch) || focusesLupe.test(closeFn), 'focus() on the lupe button after Escape');
});
