import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyAfter, markupOf, read, rules, styleOf } from './testkit.ts';

function mobile(css: string): { selector: string; body: string }[] {
  const at = css.indexOf('@media (max-width: 768px)');
  if (at < 0) return [];
  return rules(bodyAfter(css, css.indexOf('{', at)));
}

const find = (rs: { selector: string; body: string }[], test: (s: string) => boolean) => rs.filter((r) => test(r.selector)).map((r) => r.body).join('\n');

const library = read('pages/Library.svelte');
const wanted = read('pages/Wanted.svelte');

test('the app strip uses shortLabels', () => {
  for (const f of ['components/AppStrip.svelte']) {
    const s = read(f);
    assert.match(s, /shortLabels\(/, f);
    assert.doesNotMatch(s, /shortOf\(/, f);
  }
});

test('library rows are two-column cards on phones', () => {
  const rs = mobile(styleOf(library));
  const title = find(rs, (s) => s.endsWith('td[data-label="Title"]'));
  assert.match(title, /grid-column\s*:/);
  assert.match(find(rs, (s) => s.endsWith('td[data-label="Title"]::before')), /display\s*:\s*none/);
  const row = find(rs, (s) => /(^|[\s>])tr$/.test(s));
  assert.match(row, /display\s*:\s*grid/);
  assert.match(row, /grid-template-columns\s*:\s*(1fr 1fr|repeat\(2)/);
  assert.match(find(rs, (s) => s.endsWith('td[data-label]::before')), /display\s*:\s*block/);
});

test('menu and icon know more', () => {
  assert.match(read('components/Menu.svelte'), /icon:[^;]*'more'/);
  assert.match(read('components/Icon.svelte'), /\bmore\b/);
});

test('the bottom bar does not take the global .bar class, whose bottom margin left a gap below it', () => {
  const nav = read('components/BottomNav.svelte');
  assert.doesNotMatch(markupOf(nav), /class="bar"/);
  assert.match(markupOf(nav), /class="dock float"/);
});
