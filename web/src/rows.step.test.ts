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
