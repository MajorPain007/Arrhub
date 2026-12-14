import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from './testkit.ts';
import { rowStep } from './lib/releases.ts';

test('release and Prowlarr search results render in steps, so hundreds of hits do not build one huge table', () => {
  assert.equal(rowStep, 100);
  for (const [file, list, key] of [['components/SearchDialog.svelte', 'shownRows', 'r.key'], ['pages/ProwlarrSearch.svelte', 'shown', 'hit.guid']]) {
    const src = read(file);
    assert.match(src, /let limit = \$state\(rowStep\)/, file);
    assert.match(src, new RegExp(`\\{#each ${list}\\.slice\\(0, limit\\) as \\w+ \\(${key.replace('.', '\\.')}\\)\\}`), file);
    assert.match(src, new RegExp(`\\{#if ${list}\\.length > limit\\}[\\s\\S]*?onclick=\\{\\(\\) => \\(limit \\+= rowStep\\)\\}[\\s\\S]*?t\\('release\\.more', \\{ count: Math\\.min\\(rowStep, ${list}\\.length - limit\\) \\}\\)`), file);
  }
});

test('a new search, filter or sort starts again with the first step', () => {
  assert.match(read('components/SearchDialog.svelte'), /\$effect\(\(\) => \{\s*void searches\.shown;\s*filter = \{ \.\.\.noFilter \};\s*filtersOpen = false;\s*failure = '';\s*limit = rowStep;\s*\}\);/);
  assert.match(read('components/SearchDialog.svelte'), /\$effect\(\(\) => \{\s*void \[JSON\.stringify\(filter\), sort, direction\];\s*limit = rowStep;\s*\}\);/);
  assert.match(read('pages/ProwlarrSearch.svelte'), /\$effect\(\(\) => \{\s*void \[rows, filter, sortKey, direction\];\s*limit = rowStep;\s*\}\);/);
});

test('the library builds its entries in steps while scrolling, in every view', () => {
  const src = read('pages/Library.svelte');
  assert.match(src, /let limit = \$state\(rowStep\)/);
  assert.match(src, /let visible = \$derived\(shown\.slice\(0, limit\)\)/);
  assert.doesNotMatch(src, /\{#each shown as/);
  assert.equal(src.match(/\{#each visible as i \(i\.id\)\}/g)?.length, 8);
  assert.match(src, /\{#if shown\.length > limit\}\s*\{#key limit\}<div class="more" use:more><\/div>\{\/key\}\s*\{\/if\}/);
  assert.match(src, /new IntersectionObserver\(\(\[e\]\) => \{\s*if \(e\.isIntersecting\) limit \+= rowStep;\s*\}/);
  assert.match(src, /\$effect\(\(\) => \{\s*void \[JSON\.stringify\(filter\), sortKey, direction, view\];\s*limit = rowStep;\s*\}\);/);
});

test('the letter bar renders up to the target before it jumps, select all still takes every match', () => {
  const src = read('pages/Library.svelte');
  assert.match(src, /async function jump\(id: number \| null\) \{\s*if \(!id\) return;\s*limit = Math\.max\(limit, shown\.findIndex\(\(i\) => i\.id === id\) \+ rowStep\);\s*await tick\(\);/);
  assert.match(src, /function toggleAll\(\) \{\s*const ids = shown\.map/);
  assert.match(src, /let allShown = \$derived\(shown\.length > 0 && shown\.every/);
});
