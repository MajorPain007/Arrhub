import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyAfter, read, rules, styleOf } from './testkit.ts';

function mobile(css: string): { selector: string; body: string }[] {
  const at = css.indexOf('@media (max-width: 768px)');
  if (at < 0) return [];
  return rules(bodyAfter(css, css.indexOf('{', at)));
}

function desktop(css: string): { selector: string; body: string }[] {
  const at = css.indexOf('@media (min-width: 769px)');
  if (at < 0) return [];
  return rules(bodyAfter(css, css.indexOf('{', at)));
}

const find = (rs: { selector: string; body: string }[], test: (s: string) => boolean) => rs.filter((r) => test(r.selector)).map((r) => r.body).join('\n');

const rail = read('components/Sidebar.svelte');
const header = read('components/Header.svelte');
const searchBox = read('components/SearchBox.svelte');
const library = read('pages/Library.svelte');

test('page title is not cut to nothing', () => {
  const h1 = find(rules(styleOf(header)), (s) => s === 'h1');
  const m = h1.match(/min-width\s*:\s*([\d.]+)ch/);
  assert.ok(m, 'min-width in ch');
  assert.ok(Number(m[1]) >= 8);
});

test('search box shrinks on desktop', () => {
  const rs = desktop(styleOf(searchBox));
  const search = find(rs, (s) => s === '.search');
  assert.match(search, /flex\s*:\s*0 1 260px/);
  const m = search.match(/min-width\s*:\s*(\d+)px/);
  assert.ok(m, 'min-width in px');
  assert.ok(Number(m[1]) >= 100 && Number(m[1]) <= 200);
  const box = find(rs, (s) => s === '.box');
  assert.match(box, /width\s*:\s*100%/);
  assert.doesNotMatch(box, /width\s*:\s*260px/);
});
