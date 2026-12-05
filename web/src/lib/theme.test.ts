import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_THEME, THEMES, applyTheme, resolveTheme, saveTheme, themeOf } from './theme.ts';

const store = (value: string | null) => ({ getItem: (_: string) => value });
const memory = () => {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};
const rootOf = () => ({ dataset: {} as Record<string, string | undefined> });

test('the three themes are offered in order', () => {
  assert.deepEqual([...THEMES], ['dark', 'light', 'system']);
});

test('the default is system', () => {
  assert.equal(DEFAULT_THEME, 'system');
});

test('every saved theme is read back', () => {
  for (const theme of THEMES) assert.equal(themeOf(store(theme)), theme);
});

test('an unknown, empty or missing value falls back to the default', () => {
  for (const v of ['bogus', '', 'LIGHT', 'Dark', ' dark', 'null', 'auto', null]) assert.equal(themeOf(store(v)), DEFAULT_THEME, String(v));
});

test('a throwing storage falls back to the default', () => {
  const broken = { getItem: () => { throw new Error('denied'); } };
  assert.doesNotThrow(() => themeOf(broken));
  assert.equal(themeOf(broken), DEFAULT_THEME);
});

test('the theme is read from the key arrhub.theme', () => {
  const keys: string[] = [];
  themeOf({ getItem: (k: string) => { keys.push(k); return 'light'; } });
  assert.deepEqual(keys, ['arrhub.theme']);
});

test('the theme is saved under the key arrhub.theme', () => {
  const m = memory();
  saveTheme(m, 'light');
  assert.deepEqual([...m.data], [['arrhub.theme', 'light']]);
});

test('saving to a throwing storage does not throw', () => {
  assert.doesNotThrow(() => saveTheme({ setItem: () => { throw new Error('quota'); } }, 'dark'));
});

test('save then read gives the same theme for all three', () => {
  for (const theme of THEMES) {
    const m = memory();
    saveTheme(m, theme);
    assert.equal(themeOf(m), theme);
  }
});

test('the latest save wins', () => {
  const m = memory();
  saveTheme(m, 'light');
  saveTheme(m, 'dark');
  assert.equal(themeOf(m), 'dark');
});

test('dark and light ignore the system preference', () => {
  for (const prefersLight of [true, false]) {
    assert.equal(resolveTheme('dark', prefersLight), 'dark');
    assert.equal(resolveTheme('light', prefersLight), 'light');
  }
});

test('system follows the system preference', () => {
  assert.equal(resolveTheme('system', true), 'light');
  assert.equal(resolveTheme('system', false), 'dark');
});

test('applyTheme sets data-theme to the resolved value only', () => {
  const table: [(typeof THEMES)[number], boolean, string][] = [
    ['dark', false, 'dark'], ['dark', true, 'dark'],
    ['light', false, 'light'], ['light', true, 'light'],
    ['system', false, 'dark'], ['system', true, 'light'],
  ];
  for (const [theme, prefersLight, want] of table) {
    const r = rootOf();
    applyTheme(r, theme, prefersLight);
    assert.equal(r.dataset.theme, want, `${theme} ${prefersLight}`);
    assert.deepEqual(Object.keys(r.dataset), ['theme']);
  }
});

test('applyTheme never writes the word system', () => {
  for (const prefersLight of [true, false]) {
    const r = rootOf();
    applyTheme(r, 'system', prefersLight);
    assert.notEqual(r.dataset.theme, 'system');
  }
});

test('applyTheme follows a changing system preference and a changed choice', () => {
  const r = rootOf();
  applyTheme(r, 'system', false);
  assert.equal(r.dataset.theme, 'dark');
  applyTheme(r, 'system', true);
  assert.equal(r.dataset.theme, 'light');
  applyTheme(r, 'dark', true);
  assert.equal(r.dataset.theme, 'dark');
});

test('applyTheme leaves other data attributes alone', () => {
  const r = { dataset: { glass: 'liquid', refract: '1' } as Record<string, string | undefined> };
  applyTheme(r, 'light', false);
  assert.deepEqual(r.dataset, { glass: 'liquid', refract: '1', theme: 'light' });
});
