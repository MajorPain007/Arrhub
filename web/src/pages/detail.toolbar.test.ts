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

test('the episode rows show the chosen columns, remember the choice and monitor a range on shift-click', () => {
  assert.match(src, /storedEpisodeColumns\(read\(episodeColumnsKey\)\)/);
  assert.match(src, /write\(episodeColumnsKey, next\)/);
  assert.match(src, /episodeCell\(k, e\)/);
  assert.match(src, /markEpisode\(e, g\.episodes\.map\(\(x\) => x\.id\), ev\.shiftKey\)/);
  assert.match(src, /markRange\(e, ids, marked, shift\)/);
  assert.match(src, /\.tone\.warn \{/);
});

test('the column cells carry their label and show it on the phone', () => {
  assert.match(src, /class="cell"[^>]*data-label=\{label\}/);
  assert.match(src, /@media \(max-width: 768px\) \{[^}]*\.cell::before \{\s*content: attr\(data-label\) ': ';/);
});

test('a click anywhere in the head of a season opens it, the open season closes at its end too', () => {
  assert.match(src, /\.toggle::after \{\s+position: absolute;\s+inset: 0;/);
  assert.match(src, /\.season-head \{\s+position: relative;/);
  assert.match(src, /class="fold"[^\n]+onclick=\{\(\) => toggle\(g\.number\)\}/);
});
