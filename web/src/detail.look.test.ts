import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const detail = readFileSync(new URL('./pages/Detail.svelte', import.meta.url), 'utf8');
const style = detail.slice(detail.indexOf('<style'));
const rule = (selector: string) => style.match(new RegExp(`${selector.replace(/[.]/g, '\\.')}[^{]*\\{[^}]*\\}`))?.[0] ?? '';

test('the detail page shows a large fanart header', () => {
  const m = detail.match(/<Backdrop[^>]*height="clamp\((\d+)px/);
  assert.ok(m && Number(m[1]) >= 240);
});

test('the action row, the facts and the overview are glass cards through the shared variables', () => {
  for (const sel of ['.buttons', '.facts,']) {
    const r = rule(sel);
    assert.match(r, /background:\s*var\(--glass\)/, sel);
    assert.match(r, /backdrop-filter:\s*var\(--lg-filter\)/, sel);
    assert.match(r, /border-radius:\s*var\(--radius-lg\)/, sel);
  }
});

test('Search is the one blue main action of the action row', () => {
  const row = detail.slice(detail.indexOf('<div class="buttons">'), detail.indexOf('</div>', detail.indexOf('<div class="buttons">')));
  assert.equal((row.match(/class="btn small primary"/g) ?? []).length, 1);
  assert.match(row, /primary"[^>]*onclick=\{\(\) => search\(/);
});
