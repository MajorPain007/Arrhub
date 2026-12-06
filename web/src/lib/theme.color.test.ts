import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from '../testkit.ts';
import { syncThemeColor } from './theme.ts';

test('syncThemeColor sets every meta to the trimmed background', () => {
  const metas = [{ content: '' }, { content: '#000' }];
  syncThemeColor(metas, '  #1f1f1f ');
  assert.deepEqual(metas.map((m) => m.content), ['#1f1f1f', '#1f1f1f']);
});

test('syncThemeColor accepts an empty list', () => {
  assert.doesNotThrow(() => syncThemeColor([], '#fff'));
});

test('theme.ts reads the theme colour from the --bg variable and holds no colour value', () => {
  const src = read('lib/theme.ts');
  assert.ok(src.includes('--bg'));
  assert.ok(src.includes('getComputedStyle'));
  assert.ok(src.includes('meta[name="theme-color"]'));
  assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(src, /rgba?\(/);
  assert.match(src, /export function showTheme\(/);
});

test('main.ts and the theme picker call showTheme and not applyTheme', () => {
  for (const f of ['main.ts', 'components/ThemePicker.svelte']) {
    const src = read(f);
    assert.ok(src.includes('showTheme('), f);
    assert.doesNotMatch(src, /applyTheme\(/, f);
  }
  const main = read('main.ts');
  const listener = main.match(/addEventListener\('change',[^\n]*/);
  assert.ok(listener, 'no change listener');
  assert.ok(listener[0].includes('showTheme('));
});
