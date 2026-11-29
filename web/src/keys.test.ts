import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const srcDir = new URL('.', import.meta.url).pathname;
const keysOf = (file: string): string[] => [...readFileSync(join(srcDir, file), 'utf8').matchAll(/\{#each ([^\n]+?) as ([^\n(]+?) \(([^\n]*?)\)\}/g)].map((m) => `${m[1]} as ${m[2]} (${m[3]})`);

test('the quality profile editor keys qualities and groups by kind and number, never by the bare number', () => {
  const keys = keysOf('components/QualityProfiles.svelte').filter((k) => /editing\.items|order|item\.items/.test(k.split(' as ')[0]));
  assert.ok(keys.length >= 3, keys.join('\n'));
  for (const k of keys) assert.match(k, /\(itemKey\(/, k);
});

test('texts and release ids from the apps are not used alone as keys', () => {
  for (const file of ['components/SearchDialog.svelte', 'pages/ManualImport.svelte']) {
    for (const k of keysOf(file)) {
      assert.doesNotMatch(k, /as why \(why\)/, `${file}: ${k}`);
      assert.doesNotMatch(k, /\(r\.guid\)/, `${file}: ${k}`);
    }
  }
});

test('warnings, disk paths and tag numbers from the apps are keyed by position, never by their own value', () => {
  const files: [string, RegExp][] = [
    ['pages/Activity.svelte', /\(w\)/],
    ['components/SystemInfo.svelte', /\(d\.path\)/],
    ['components/RecordArea.svelte', /as t \(t\)/],
  ];
  for (const [file, bad] of files) {
    const src = readFileSync(join(srcDir, file), 'utf8');
    assert.doesNotMatch(src, new RegExp(`\\{#each [^\\n]*${bad.source}`), file);
  }
  assert.equal(keysOf('pages/Activity.svelte').filter((k) => k.includes('warnings')).length, 2);
});
