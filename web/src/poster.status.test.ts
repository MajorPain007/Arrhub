import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('poster cards show the status bar under the poster and one click opens the title', () => {
  const lib = read('pages/Library.svelte');
  const grid = lib.slice(lib.indexOf('<div class="grid"'), lib.indexOf('class="tablewrap"'));
  assert.match(grid, /<StatusBar\b/);
  assert.match(grid, /statusBar\(type, i[,)]/);
  assert.ok(grid.indexOf('<Poster') < grid.indexOf('<StatusBar') && grid.indexOf('<StatusBar') < grid.indexOf('class="title"'));
  assert.match(grid, /<a href=\{href\(i\)\}[^>]*>\s*<Poster/);
  assert.doesNotMatch(lib, /inspector/i);
});

test('the status bar colours follow Sonarr: green complete, blue running, red missing, yellow not monitored', () => {
  const s = read('components/StatusBar.svelte');
  for (const [kind, colour] of [['complete', '--fill-ok'], ['running', '--fill-acc'], ['missing', '--fill-err'], ['unmonitored', '--fill-warn']]) {
    assert.match(s, new RegExp(`\\.${kind}\\s*\\{[^}]*var\\(${colour}\\)`), kind);
  }
});
