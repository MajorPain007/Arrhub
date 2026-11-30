import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const srcDir = new URL('.', import.meta.url).pathname;

for (const page of ['Library', 'ActivityHistory']) {
  const text = readFileSync(join(srcDir, `pages/${page}.svelte`), 'utf8');

  test(`${page} imports keptThenFresh from lib/kept.ts and calls it`, () => {
    assert.match(text, /import\s*\{[^}]*\bkeptThenFresh\b[^}]*\}\s*from\s*'\.\.\/lib\/kept\.ts'/);
    assert.match(text, /keptThenFresh\s*\(/);
  });

  test(`${page} keeps its Map in a module script`, () => {
    const m = text.match(/<script\s+module[^>]*>([\s\S]*?)<\/script>/);
    assert.ok(m, 'no <script module> block');
    assert.match(m[1], /new Map/);
  });
}

test('Library starts loading untracked, so showing the kept list inside the effect does not loop', () => {
  const text = readFileSync(join(srcDir, 'pages/Library.svelte'), 'utf8');
  assert.match(text, /\$effect\(\(\) => \{\s*untrack\(load\);\s*\}\);/);
});
