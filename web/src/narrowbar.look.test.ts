import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('library table hides profile, tags, size and added in narrow containers on the desktop only', () => {
  const lib = read('pages/Library.svelte');
  assert.match(lib, /\.tablewrap\s*\{[^}]*container:\s*lib\s*\/\s*inline-size/);
  assert.match(lib, /@media \(min-width: 769px\)\s*\{\s*@container lib \(max-width: \d+px\)\s*\{\s*\.opt\s*\{\s*display:\s*none/);
  assert.match(lib, /@container lib \(max-width: \d+px\)\s*\{\s*\.late\s*\{\s*display:\s*none/);
  for (const col of ['Profile', 'Tags', 'Size']) {
    assert.match(lib, new RegExp(`<th class="[^"]*\\bopt\\b[^"]*">${col}</th>`), `${col} header`);
    assert.match(lib, new RegExp(`<td class="[^"]*\\bopt\\b[^"]*" data-label="${col}"`), `${col} cell`);
  }
  assert.match(lib, /<th class="[^"]*\blate\b[^"]*">Added<\/th>/);
});

test('the downloads badge shrinks to a count on a narrow bar with tools', () => {
  const header = read('components/Header.svelte');
  assert.match(header, /let tiny = \$derived\(dock\.tools > 0 && width <= \d+\)/);
  assert.match(header, /<ActivityBadge[^>]*\{tiny\}/);
  const badge = read('components/ActivityBadge.svelte');
  assert.match(badge, /badgeCount\(live\.queue\)/);
  assert.match(badge, /aria-label=\{text\}/);
});

test('the collapsed search is an icon button without extra padding', () => {
  const search = read('components/SearchBox.svelte');
  assert.match(search, /\.search\.compact \.lupe\s*\{[^}]*width:\s*var\(--tap\)[^}]*padding:\s*0/);
});
