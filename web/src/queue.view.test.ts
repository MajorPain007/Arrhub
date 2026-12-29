import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the queue page links titles, keeps priority and category to SABnzbd rows and shows the library shelf only in the history', () => {
  const src = read('pages/Activity.svelte');
  assert.match(read('components/QueueTable.svelte'), /itemRoute\(item\)/);
  assert.match(src, /\{#if library && tab === 'history'\}/);
  assert.match(src, /if \(library && tab === 'history'\) loadAdded\(\)/);
  const priority = src.indexOf("aria-label={t('act.priorityOf'");
  const before = src.lastIndexOf('{#if', priority);
  assert.match(src.slice(before, priority), /sabControls\(item, inSab\)/);
  const move = src.indexOf("t('act.moveItem'");
  assert.match(src.slice(src.lastIndexOf('{#if', move), move), /sabControls\(item, inSab\)/);
});

test('Remove and Grab Selected act only on shown rows and the status symbol carries the messages', () => {
  const src = read('pages/Activity.svelte');
  assert.match(src, /let chosen = \$derived\(queue\?\.items\.filter\(\(i\) => selected\[i\.key\]\) \?\? \[\]\);/);
  assert.match(src, /<QueueTable items=\{shown\} [^>]*bind:selected /);
  const table = read('components/QueueTable.svelte');
  assert.match(table, /\{#each items as item \(item\.key\)\}[\s\S]*<input type="checkbox" bind:checked=\{selected\[item\.key\]\} \{@attach \(\) => \(\) => delete selected\[item\.key\]\}/);
  assert.match(table, /@const tip = tipOf\(item, problem\)\}[\s\S]*?title=\{tip\}/);
  assert.match(table, /const tipOf = .*item\.warnings/);
});

test('the navigation shows the queue count where the menu data asks for it', () => {
  for (const f of ['components/Sidebar.svelte', 'components/Segment.svelte']) assert.match(read(f), /<QueueCount /, f);
});

test('Move to category of a downloader gets the picked downloads and the import button opens the dialog for its row', () => {
  const src = read('pages/Activity.svelte');
  assert.match(src, /onclick=\{\(\) => askMove\(picked\)\}><Icon name="folder"/);
  assert.match(src, /aria-label=\{t\('act\.importItem', \{ name: item\.title \}\)\} onclick=\{\(\) => \(\(importing = item\), \(importOpen = true\)\)\}/);
  assert.match(src, /\{#if importing && importInstance\}\s*<ImportDialog bind:open=\{importOpen\} instance=\{importInstance\} downloadId=\{importing\.downloadId!\}/);
});
