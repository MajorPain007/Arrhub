import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const detail = readFileSync(new URL('./pages/Detail.svelte', import.meta.url), 'utf8');
const style = detail.slice(detail.indexOf('<style'));
const rule = (selector: string) => style.match(new RegExp(`${selector.replace(/[.]/g, '\\.')}[^{]*\\{[^}]*\\}`))?.[0] ?? '';

test('the detail page shows a large fanart header', () => {
  const m = detail.match(/\.head\s*\{[^}]*min-height:\s*clamp\((\d+)px/);
  assert.ok(m && Number(m[1]) >= 240);
  assert.match(detail, /<Backdrop[^>]*height="auto"/);
});

test('the facts and the overview are glass cards through the shared variables', () => {
  for (const sel of ['.facts,']) {
    const r = rule(sel);
    assert.match(r, /background:\s*var\(--glass\)/, sel);
    assert.match(r, /backdrop-filter:\s*var\(--lg-filter\)/, sel);
    assert.match(r, /border-radius:\s*var\(--radius-lg\)/, sel);
  }
});
