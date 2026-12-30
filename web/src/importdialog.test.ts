import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const path = (p: string) => new URL(p, import.meta.url);
const read = (p: string) => readFileSync(path(p), 'utf8');

test('ImportDialog wraps ManualImport in a Dialog and has no table or own request', () => {
  assert.ok(existsSync(path('components/ImportDialog.svelte')));
  const src = read('components/ImportDialog.svelte');
  assert.match(src, /import\s+\w+\s+from\s+'\.\.\/pages\/ManualImport\.svelte'/);
  assert.match(src, /import\s+\w+\s+from\s+'\.\/Dialog\.svelte'/);
  assert.doesNotMatch(src, /<table/);
  assert.doesNotMatch(src, /manualUrl\(/);
});

test('Activity opens the import dialog from a button on rows that need an import', () => {
  const src = read('pages/Activity.svelte');
  assert.match(src, /import\s+\w+\s+from\s+'\.\.\/components\/ImportDialog\.svelte'/);
  assert.doesNotMatch(src, /<table/);
  assert.match(src, /canImport\(item\)/);
  assert.match(src, /<ImportDialog/);
  assert.match(src, /<button[^>]*aria-label=\{t\('act\.importItem'/);
  assert.match(src, /shownItems\(/);
  assert.match(src, /attentionCount\(/);
});

test('ManualImport takes an optional queued download and is opened only as a dialog', () => {
  const props = read('pages/ManualImport.svelte').split('\n').filter((l) => l.includes('$props()'));
  assert.ok(props.some((l) => /\bqueued\?: string\b/.test(l)), props.join('\n'));
  assert.doesNotMatch(read('Shell.svelte'), /ManualImport/);
  for (const f of ['pages/Wanted.svelte', 'pages/Library.svelte']) assert.match(read(f), /<ImportDialog bind:open=\{importOpen\} \{instance\} \/>/, f);
  assert.match(read('pages/Wanted.svelte'), /kind === 'missing' \? \[\{ label: t\('wanted\.manualImport'\)/);
});

test('Activity shows Import only for canImport rows and hints at Manual Import without a download id', () => {
  const src = read('pages/Activity.svelte');
  assert.match(src, /\{#if canImport\(item\) && !item\.downloadId\}[\s\S]*t\('act\.importHint'\)[\s\S]*\{:else if canImport\(item\)\}\s*<button/);
  assert.doesNotMatch(src, /\{#if problem && item\.downloadId\}/);
});

test('Needs attention is a choice of the Filter menu and only shown rows are selected', () => {
  const src = read('pages/Activity.svelte');
  assert.match(src, /<MenuItem label=\{t\('act\.needsCount'[^\n]* on=\{onlyAttention\}/);
  assert.match(src, /selectedOf\(own,/);
  assert.match(src, /const own = shown\.filter/);
  assert.doesNotMatch(src, /queue\.items\.filter\(\(i\) => i\.sab\?\.instance === d\.instance\)/);
});

test('the queue status icon has a screen reader text even without messages', () => {
  const src = read('components/QueueTable.svelte');
  const tag = src.match(/<span class="alert"[^>]*>/);
  assert.ok(tag, 'no alert span');
  assert.match(tag[0], /role="img"/);
  assert.match(tag[0], /aria-label=\{tip\}/);
});

test('the import bar sits in the dialog footer below the scrolling body, not over the table', () => {
  const dialog = read('components/Dialog.svelte');
  assert.match(dialog, /<div class="body">[\s\S]*?<\/div>[\s\S]*\{:else if footer\}<footer>\{@render footer\(\)\}<\/footer>\{\/if\}/);
  assert.match(read('components/ImportDialog.svelte'), /<Dialog [^>]*\{footer\}>[\s\S]*bind:footer/);
  const page = read('pages/ManualImport.svelte');
  assert.match(page, /\{#snippet bar\(\)\}/);
  assert.doesNotMatch(page, /<tfoot|position: sticky/);
});
