import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('library table scrolls sideways inside its own container and shows the chosen columns', () => {
  const lib = read('pages/Library.svelte');
  assert.match(lib, /\.tablewrap\s*\{[^}]*container:\s*lib\s*\/\s*inline-size/);
  assert.match(lib, /\.tablewrap\s*\{[^}]*overflow-x:\s*auto/);
  assert.match(lib, /\{#each shownColumns as c \(c\.key\)\}/);
  assert.doesNotMatch(lib, /\.opt\s*\{/);
});

test('the downloads badge shrinks to a count on a narrow bar with tools', () => {
  const header = read('components/Header.svelte');
  assert.match(header, /let tiny = \$derived\(!narrow\.on && mode\.tiny\)/);
  assert.match(header, /<ActivityBadge[^>]*\{tiny\}/);
  const badge = read('components/ActivityBadge.svelte');
  assert.match(badge, /badgeCount\(live\.queue\)/);
  assert.match(badge, /aria-label=\{text\}/);
});

test('the phone keeps its own header: squeeze, tiny and mid only apply on the desktop', () => {
  const header = read('components/Header.svelte');
  for (const n of ['mid', 'tiny', 'squeeze']) assert.match(header, new RegExp(`let ${n} = \\$derived\\(!narrow\\.on && mode\\.`));
});

test('the collapsed search is an icon button without extra padding', () => {
  const search = read('components/SearchBox.svelte');
  assert.match(search, /\.search\.compact \.lupe\s*\{[^}]*width:\s*var\(--tap\)[^}]*padding:\s*0/);
});
