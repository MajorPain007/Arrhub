import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rules } from './testkit.ts';

const source = readFileSync(new URL('pages/Library.svelte', import.meta.url), 'utf8');
const css = source.slice(source.indexOf('>', source.indexOf('<style')) + 1);
const markup = source.slice(0, source.indexOf('<style'));

const all = rules(css);
const rule = (selector: string) => all.filter((r) => r.selector === selector);
const first = (selector: string) => {
  const r = rule(selector);
  assert.ok(r.length > 0, `no rule ${selector}`);
  return r.map((x) => x.body).join('\n');
};

test('the jump column is not fixed but sticky', () => {
  const body = first('.jumpcol');
  assert.doesNotMatch(body, /position\s*:\s*fixed/);
  assert.match(body, /position\s*:\s*sticky/);
});

test('the jump column has a glass background', () => {
  assert.match(first('.jumpcol'), /background\s*:\s*var\(--glass/);
});

test('disabled jump letters keep full opacity', () => {
  assert.doesNotMatch(first('.jumpcol button:disabled'), /opacity/);
});

test('no jump column rule lowers opacity', () => {
  for (const r of all.filter((x) => /\.jumpcol/.test(x.selector))) assert.doesNotMatch(r.body, /opacity/, r.selector);
});

test('the table sits in its own scrolling wrapper', () => {
  const at = markup.search(/class="[^"]*\btablewrap\b[^"]*"/);
  assert.ok(at >= 0, 'no tablewrap element');
  const table = markup.indexOf('<table class="list"');
  assert.ok(table > at, 'the table is not after the wrapper');
  const between = markup.slice(at, table);
  assert.doesNotMatch(between, /<\/div>\s*$/);
  assert.match(first('.tablewrap'), /overflow-x\s*:\s*auto/);
});

test('the table cells take their text from cellText and no longer from when', () => {
  assert.match(markup, /cellText\(/);
  assert.doesNotMatch(markup, /(?<![\w.])when\(/);
});

test('the frame lays the content and the jump column side by side', () => {
  assert.match(first('.frame'), /display\s*:\s*(flex|grid)/);
});

test('the content column may shrink so that only the table scrolls', () => {
  assert.match(first('.page'), /min-width\s*:\s*0/);
});

test('the search field in the toolbar has a placeholder short enough for its narrow width', () => {
  const field = markup.match(/\{#if !narrow\.on\}<input class="input search"[^>]*>/)?.[0] ?? '';
  assert.match(field, /placeholder=\{t\('add\.search'\)\}/);
  assert.match(field, /aria-label=\{t\('library\.searchTitle'\)\}/);
});

test('the mobile table styles the title cell by class, not by its translated label', () => {
  const src = source;
  assert.match(src, /<td class="name" data-label=\{t\('lib\.col\.title'\)\}>/);
  assert.match(src, /\.tablewrap td\.name \{/);
  assert.doesNotMatch(src, /\[data-label="/);
});
