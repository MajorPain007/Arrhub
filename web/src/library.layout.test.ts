import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('pages/Library.svelte', import.meta.url), 'utf8');
const css = source.slice(source.indexOf('>', source.indexOf('<style')) + 1);
const markup = source.slice(0, source.indexOf('<style'));

function bodyAfter(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

function rules(text: string): { selector: string; body: string }[] {
  const out: { selector: string; body: string }[] = [];
  const re = /([^{};]+)\{/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const body = bodyAfter(text, m.index + m[0].length - 1);
    const selector = m[1].trim();
    if (!selector.startsWith('@')) out.push({ selector, body });
  }
  return out;
}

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

test('the Added column uses addedDate and no longer when', () => {
  assert.match(markup, /addedDate\(/);
  assert.doesNotMatch(markup, /(?<![\w.])when\(/);
});

test('the frame lays the content and the jump column side by side', () => {
  assert.match(first('.frame'), /display\s*:\s*(flex|grid)/);
});

test('the content column may shrink so that only the table scrolls', () => {
  assert.match(first('.page'), /min-width\s*:\s*0/);
});
