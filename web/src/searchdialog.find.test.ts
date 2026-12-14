import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markupOf, read } from './testkit.ts';

const src = read('components/SearchDialog.svelte');
const script = src.slice(0, src.indexOf('</script>'));
const markup = markupOf(src).slice(src.indexOf('</script>'));

test('Ctrl+F and Cmd+F focus the release search instead of the browser find', () => {
  const handler = markup.match(/<svelte:window\s+onkeydown=\{(\w+)\}/)?.[1];
  assert.ok(handler, 'a window keydown handler');
  const body = script.slice(script.indexOf(`function ${handler}`));
  assert.match(body, /ctrlKey/);
  assert.match(body, /metaKey/);
  assert.match(body, /'f'/);
  assert.match(body, /preventDefault\(\)/);
  const input = markup.match(/<input[^>]*type="search"[^>]*>/)?.[0] ?? '';
  const ref = input.match(/bind:this=\{(\w+)\}/)?.[1];
  assert.ok(ref, 'the search field needs bind:this');
  assert.match(body, new RegExp(`${ref}\\??\\.focus\\(\\)`));
});

test('Escape in the release search clears it before the dialog closes', () => {
  const input = markup.match(/<input[^>]*type="search"[^>]*>/)?.[0] ?? '';
  const handler = input.match(/onkeydown=\{(\w+)\}/)?.[1];
  assert.ok(handler, 'the search field needs a keydown handler');
  const body = script.slice(script.indexOf(`function ${handler}`));
  assert.match(body.slice(0, 200), /'Escape'/);
  assert.match(body.slice(0, 200), /preventDefault\(\)/);
});

test('the release search starts empty for every search', () => {
  const reset = script.slice(script.indexOf('void searches.shown'));
  assert.match(reset.slice(0, 120), /filter\s*=\s*\{\s*\.\.\.noFilter\s*\}/);
});
