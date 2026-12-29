import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaBlocks, read, rules, styleOf } from './testkit.ts';

const mobile = (css: string) => rules(mediaBlocks(css).filter((b) => b.query.trim() === '(max-width: 768px)').map((b) => b.css).join('\n'));

const find = (rs: { selector: string; body: string }[], test: (s: string) => boolean) => rs.filter((r) => test(r.selector)).map((r) => r.body).join('\n');

const library = read('pages/Library.svelte');
const wanted = read('pages/Wanted.svelte');

test('library rows are two-column cards on phones', () => {
  const rs = mobile(styleOf(library));
  const title = find(rs, (s) => s.endsWith('td.name'));
  assert.match(title, /grid-column\s*:/);
  assert.match(find(rs, (s) => s.endsWith('td.name::before')), /display\s*:\s*none/);
  const row = find(rs, (s) => /(^|[\s>])tr$/.test(s));
  assert.match(row, /display\s*:\s*grid/);
  assert.match(row, /grid-template-columns\s*:\s*(1fr 1fr|repeat\(2)/);
  assert.match(find(rs, (s) => s.endsWith('td[data-label]::before')), /display\s*:\s*block/);
});

test('menu and icon know more', () => {
  assert.match(read('components/Menu.svelte'), /icon\?:[^;]*'more'/);
  assert.match(read('lib/icons.ts'), /\bmore\b/);
});
