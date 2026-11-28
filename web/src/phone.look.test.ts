import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const phoneStyle = (s: string) => s.slice(s.indexOf('@media (max-width: 768px)'));

test('phones get an iOS header: app icons on top, then a large title, then the segment switch', () => {
  const shell = read('Shell.svelte');
  const at = (t: string) => shell.indexOf(t);
  assert.ok(at('<AppStrip') < at('<Header') && at('<Header') < at('<PageTabs'));
  const h1 = phoneStyle(read('components/Header.svelte')).match(/h1\s*\{[^}]*\}/)?.[0] ?? '';
  assert.ok(Number(h1.match(/font-size:\s*(\d+)px/)?.[1]) >= 26);
  assert.match(h1, /font-weight:\s*700/);
});

test('the strip carries the top safe area and the bottom bar the bottom one', () => {
  assert.match(phoneStyle(read('components/AppStrip.svelte')), /padding:\s*var\(--safe-top\)/);
  assert.doesNotMatch(phoneStyle(read('components/Header.svelte')), /safe-top/);
  const nav = phoneStyle(read('components/BottomNav.svelte'));
  assert.match(nav, /\.dock\s*\{[^}]*padding:[^;]*var\(--safe-bottom\)/);
  assert.match(nav, /\.dock\s*\{[^}]*height:\s*calc\(var\(--bottom-nav\) \+ var\(--safe-bottom\)\)/);
});

test('the active item of the bottom bar is marked by colour, not by a heavy border', () => {
  const nav = phoneStyle(read('components/BottomNav.svelte'));
  assert.match(nav, /a\.active,\s*button\.active\s*\{\s*color:\s*var\(--app\)/);
  assert.doesNotMatch(nav, /border-top:\s*3px/);
});
