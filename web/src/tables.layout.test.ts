import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mediaBlocks, rules } from './testkit.ts';

const css = readFileSync(new URL('app.css', import.meta.url), 'utf8');
const body = (text: string, selector: string) => rules(text).filter((r) => r.selector === selector).map((r) => r.body).join('\n');
const phone = mediaBlocks(css).filter((b) => b.query.trim() === '(max-width: 768px)').map((b) => b.css).join('\n');
const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

test('table heads wrap at spaces so long German heads do not widen the page', () => {
  assert.doesNotMatch(body(css, '.list th'), /white-space:\s*nowrap/);
  assert.doesNotMatch(body(css, '.list th'), /hyphens/);
});

test('only marked cells break inside words on the desktop, so short columns keep their words', () => {
  assert.match(body(css, '.list th,\n.list td'), /overflow-wrap:\s*break-word/);
  assert.match(body(css, '.list td.long'), /overflow-wrap:\s*anywhere/);
  assert.match(read('components/Backups.svelte'), /<td class="long" data-label=\{t\('common\.name'\)\}>\{b\.name\}<\/td>/);
  assert.match(read('pages/Settings.svelte'), /<td class="long" data-label=\{t\('settings\.col\.url'\)\}>\{i\.url\}<\/td>/);
});

test('a note in the action column wraps, buttons stay on one line on the desktop', () => {
  assert.match(body(css, '.list .end'), /white-space:\s*nowrap/);
  assert.match(body(css, '.list .end .dim'), /white-space:\s*normal/);
});

test('on phones card values break anywhere and the action buttons wrap inside the card', () => {
  assert.match(body(phone, '.list td'), /overflow-wrap:\s*anywhere/);
  const end = body(phone, '.list .end');
  assert.match(end, /flex-wrap:\s*wrap/);
  assert.match(end, /white-space:\s*normal/);
});

test('wide tables scroll inside their own box instead of widening the page next to the open sidebar', () => {
  assert.match(body(css, '.scrollx'), /overflow-x:\s*auto/);
  assert.match(read('components/ProviderArea.svelte'), /<div class:scrollx=\{hub\}>\s*<table class="list">/);
  assert.match(read('pages/ProwlarrStats.svelte'), /<div class="scrollx">\s*<table class="list">/);
  assert.match(read('components/SabRSS.svelte'), /<div class="scrollx">\s*<table class="list filters">/);
});
