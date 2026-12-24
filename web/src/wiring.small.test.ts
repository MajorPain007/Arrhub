import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { read, styleOf } from './testkit.ts';

const files = ['', 'pages/', 'components/'].flatMap((dir) =>
  readdirSync(new URL(`./${dir}`, import.meta.url)).filter((f) => /\.(svelte|css)$/.test(f)).map((f) => dir + f));

test('the library size is zoomed on the grid, set on the page only and kept without failing', () => {
  const src = read('pages/Library.svelte');
  assert.equal(src.match(/use:zoom=\{sizer\}/g)?.length, 5);
  assert.equal(src.match(/style:--tile=/g)?.length, 1);
  assert.match(src, /<div class="page" style:--tile="\{tile\}px">/);
  assert.match(src, /try \{\s*localStorage\.setItem\([^;]*tile[^;]*;\s*\} catch \{\}/i);
});

test('the shine and the shimmer of the shell do not come back', () => {
  assert.deepEqual(files.filter((f) => read(f).includes('lg-shine')), []);
  assert.doesNotMatch(styleOf(read('Shell.svelte')), /linear-gradient/);
});

test('names of unknown profiles and tags are migrated and kept in custom filters', () => {
  const src = read('pages/Library.svelte');
  assert.match(src, /const names = migrateFilters\(saved, profiles, tags\)/);
  assert.match(src, /toStored\(draft, profiles, tags, draftFrom\?\.conditions\)/);
  assert.match(src, /draftFrom = f \?\? saved\.find/);
});

test('the import from the queue closes when done and hides the choice of the source', () => {
  const src = read('pages/ManualImport.svelte');
  assert.match(src, /if \(fixed\) ondone/);
  assert.match(src, /\{#if !fixed\}/);
  assert.match(src, /\{#if listError\}[\s\S]*\{#if error\}/);
});

test('a failed overview layout blocks customizing until it was loaded again', () => {
  const src = read('pages/Dashboard.svelte');
  assert.match(src, /layoutFailed = loaded\.failed;/);
  assert.match(src, /\{:else if !layoutFailed\}/);
  assert.match(src, /disabled=\{layoutLoading\} onclick=\{loadLayout\}/);
});

test('a cancelled touch drops nothing in the profile editor', () => {
  assert.match(read('components/QualityProfiles.svelte'), /onpointercancel=\{stopDrag\}/);
});

test('the folded segment row is hidden from keyboard and screen reader and Escape returns to the button', () => {
  const src = read('components/Segment.svelte');
  assert.match(src, /aria-hidden=\{collapsed \? 'true' : undefined\}/);
  assert.match(src, /tabindex=\{collapsed \? -1 : undefined\}/);
  assert.match(read('components/Dismiss.svelte'), /open = false;\s*button\?\.focus\(\);/);
  for (const f of ['components/Segment.svelte', 'components/Menu.svelte', 'components/BottomNav.svelte']) {
    assert.match(read(f), /<Dismiss bind:open \{root\} \{button\} \/>/, f);
    assert.match(read(f), /<button[^>]*bind:this=\{button\}/, f);
  }
});

test('the theme is applied before the browser bar reads its colour', () => {
  const src = read('lib/theme.ts').split('export function showTheme')[1];
  assert.ok(src.indexOf('applyTheme(') < src.indexOf('syncThemeColor('));
});

test('deleting on the detail page is marked as dangerous and locked while a request runs', () => {
  const src = read('pages/Detail.svelte');
  for (const name of ['deleting', 'deletingFile']) assert.match(src, new RegExp(`<ConfirmDialog bind:open=\\{${name}\\}.* danger onconfirm=`), name);
  assert.match(src, /danger: a\.key === 'delete', disabled: busy \|\| !item/);
  for (const line of read('pages/Wanted.svelte').split('\n').filter((l) => /=> searchOne\(row|onclick: searchChosen|allOpen = true/.test(l))) assert.match(line, /disabled(=\{busy\}|: busy)/, line);
});

test('after assigning files the episodes are loaded before the list of files opens again', () => {
  const src = read('pages/Detail.svelte');
  assert.match(src, /onassign=\{\(\) => \(\(showFiles = false\), \(assigning = true\)\)\}/);
  assert.match(src, /<ImportDialog bind:open=\{assigning\} \{instance\} item=\{id\}[^\n]*ondone=\{\(\) => void load\(\)\.then\(\(\) => \(showFiles = true\)\)\}/);
});
