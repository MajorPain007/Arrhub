import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const markupOf = (s: string) => s.slice(0, s.indexOf('<style'));
const styleOf = (s: string) => s.slice(s.indexOf('<style'));

const toolbar = read('components/Toolbar.svelte');

test('the toolbar is one line: no wrapping, overflow goes through fitCount into a menu', () => {
  assert.match(styleOf(toolbar), /\.toolbar\s*\{[^}]*flex-wrap\s*:\s*nowrap/);
  assert.match(toolbar, /fitCount\(/);
  assert.match(markupOf(toolbar), /<Menu label=\{t\('common\.more'\)\} icon="more"/);
  assert.match(toolbar, /new ResizeObserver\(/);
});

test('the toolbar starts flush at the left edge of the content', () => {
  const rule = styleOf(toolbar).match(/\.toolbar\s*\{[^}]*\}/)?.[0] ?? '';
  assert.match(rule, /margin\s*:[^;]*var\(--safe-left\)/);
  assert.match(rule, /padding\s*:\s*var\(--s2\) var\(--s3\)/);
});

test('library, wanted and activity use the shared toolbar and no own bar', () => {
  for (const f of ['pages/Library.svelte', 'pages/Wanted.svelte', 'pages/Activity.svelte']) {
    const m = markupOf(read(f));
    assert.match(m, /<Toolbar\b/, f);
    assert.doesNotMatch(m, /class="toolbar"|class="bar"|<Menu label="Actions"/, f);
  }
});

test('segments come from the menu definition and phones get them below the title', () => {
  assert.match(read('pages/Library.svelte'), /segmentsOf\(/);
  assert.match(read('pages/Wanted.svelte'), /segmentsOf\(/);
  assert.match(read('components/PageTabs.svelte'), /segmentsOf\(/);
  assert.match(read('Shell.svelte'), /<PageTabs\b/);
});

test('Add, Blocklist and Manual Import keep the toolbar with the segment switch', () => {
  for (const f of ['pages/Add.svelte', 'components/Blocklist.svelte', 'pages/ManualImport.svelte']) {
    const m = markupOf(read(f));
    assert.match(m, /<Toolbar\b[^>]*\{segments\}/, f);
    assert.match(read(f), /segmentsOf\(/, f);
  }
  assert.match(markupOf(read('pages/ManualImport.svelte')), /\{#if !fixed\}\s*<Toolbar/);
});
