import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from './testkit.ts';

test('every form of a settings page offers its save to the toolbar', () => {
  for (const [name, save] of [['ConfigArea', 'save: submit'], ['QualityDefinitions', 'save, tools: '], ['SabForm', 'save: () => void submit()']]) {
    const src = read(`components/${name}.svelte`);
    assert.match(src, new RegExp(`offer\\(\\(\\) => \\(\\{ dirty, busy, ${save.replace(/[()]/g, '\\$&')}`));
    assert.doesNotMatch(src, /common\.save|files\.save/, name);
  }
});

test('the toolbar saves every changed part and only those', () => {
  const src = read('components/PageTools.svelte');
  assert.match(src, /changed = \$derived\(forms\.filter\(\(p\) => p\.dirty\)\)/);
  assert.match(src, /onclick: save \}/);
  assert.match(src, /e\.key !== 's' \|\| !\(e\.ctrlKey \|\| e\.metaKey\)/);
  assert.match(src, /const save = \(\) => changed\.some\(\(p\) => p\.busy\) \|\| changed\.forEach\(\(p\) => p\.save\?\.\(\)\)/);
});

test('leaving asks as soon as one part of the page has changes', () => {
  assert.match(read('pages/ArrSettings.svelte'), /let dirty = \$derived\(\[\.\.\.parts\]\.some\(\(part\) => part\(\)\.dirty\)\);/);
});

test('a part disappears from the toolbar together with its component', () => {
  assert.match(read('lib/pagetools.svelte.ts'), /parts\.add\(part\);\s*return \(\) => parts\.delete\(part\);/);
});

test('what a card hides stays reachable: the edit dialogs offer deleting', () => {
  for (const name of ['ProviderArea', 'RecordArea', 'CustomFormats', 'AutoTagging']) assert.match(read(`components/${name}.svelte`), /\{#if [^}]+\}<button type="button" class="btn danger(?: left)?"[^\n]*removeOpen = true/);
});
