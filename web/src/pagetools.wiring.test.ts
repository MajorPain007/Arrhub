import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from './testkit.ts';

test('every form of a settings page offers its save to the toolbar and hides its own button in the second look', () => {
  for (const [name, save] of [['ConfigArea', 'save: submit'], ['QualityDefinitions', 'save']]) {
    const src = read(`components/${name}.svelte`);
    assert.match(src, new RegExp(`offer\\(\\(\\) => \\(\\{ dirty, busy, ${save} \\}\\)\\);`));
    assert.match(src, /\{#if !look\.arr\}<div class="actions"><button class="btn primary" disabled=\{busy \|\| !dirty\}>/);
  }
});

test('the toolbar saves every changed part and only those', () => {
  const src = read('components/PageTools.svelte');
  assert.match(src, /changed = \$derived\(forms\.filter\(\(p\) => p\.dirty\)\)/);
  assert.match(src, /onclick: \(\) => changed\.forEach\(\(p\) => p\.save\?\.\(\)\)/);
});

test('leaving asks as soon as one part of the page has changes', () => {
  assert.match(read('pages/ArrSettings.svelte'), /let dirty = \$derived\(\[\.\.\.parts\]\.some\(\(part\) => part\(\)\.dirty\)\);/);
});

test('a part disappears from the toolbar together with its component', () => {
  assert.match(read('lib/pagetools.svelte.ts'), /parts\.add\(part\);\s*return \(\) => parts\.delete\(part\);/);
});

test('what a card hides stays reachable: the edit dialogs offer deleting', () => {
  for (const name of ['ProviderArea', 'RecordArea', 'CustomFormats', 'AutoTagging']) assert.match(read(`components/${name}.svelte`), /\{#if look\.arr && [^}]+\}<button type="button" class="btn danger left"[^\n]*removeOpen = true/);
});
