import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('the new page and dialog exist', () => {
  assert.ok(existsSync(new URL('LibraryImport.svelte', import.meta.url)));
  assert.ok(existsSync(new URL('../components/AddDialog.svelte', import.meta.url)));
});

test('Add shows posters in a dialog and searches while typing', () => {
  const add = read('pages/Add.svelte');
  assert.match(add, /import AddDialog from '\.\.\/components\/AddDialog\.svelte'/);
  assert.match(add, /<AddDialog/);
  assert.match(add, /<ResultList/);
  assert.match(read('components/ResultList.svelte'), /<Poster[^>]*src=\{r\.poster\}[^>]*\bcaption\b/);
  assert.match(add, /\bsearchable\b/);
  assert.match(add, /\bsearchDelay\b/);
});

test('the dialog has the new options and can create tags', () => {
  const dialog = read('components/AddDialog.svelte');
  for (const word of ['monitorNewItems', 'searchCutoff', 'movieMonitor', 'TagInput']) assert.match(dialog, new RegExp(`\\b${word}\\b`), word);
});

test('the shell opens the Library Import page', () => {
  assert.match(read('Shell.svelte'), /<LibraryImport/);
});

test('Library Import imports only after a confirmation', () => {
  const page = read('pages/LibraryImport.svelte');
  assert.match(page, /\bimportCall\b/);
  assert.match(page, /\bcanImport\b/);
  assert.match(page, /<ConfirmDialog/);
});

test('none of the new screens loads a remote image', () => {
  for (const f of ['pages/Add.svelte', 'pages/LibraryImport.svelte', 'components/AddDialog.svelte']) {
    const src = read(f);
    assert.doesNotMatch(src, /remoteUrl/, f);
    const lines = src.split('\n').filter((l) => /<img|\bsrc\b/.test(l));
    for (const l of lines) assert.doesNotMatch(l, /https?:[/]{2}/, `${f}: ${l.trim()}`);
  }
});
