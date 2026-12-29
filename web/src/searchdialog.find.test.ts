import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from './testkit.ts';

const src = read('components/SearchDialog.svelte');
const script = src.slice(0, src.indexOf('</script>'));

test('the release search starts empty for every search', () => {
  const reset = script.slice(script.indexOf('void searches.shown'));
  assert.match(reset.slice(0, 120), /filter\s*=\s*\{\s*\.\.\.noFilter\s*\}/);
});
