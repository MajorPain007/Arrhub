import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const styleOf = (s: string) => s.slice(s.indexOf('>', s.indexOf('<style')) + 1);
const markupOf = (s: string) => s.slice(0, s.indexOf('<style'));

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
    const selector = m[1].trim();
    if (!selector.startsWith('@')) out.push({ selector, body: bodyAfter(text, m.index + m[0].length - 1) });
  }
  return out;
}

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

const rail = read('components/AppRail.svelte');
const header = read('components/Header.svelte');
const searchBox = read('components/SearchBox.svelte');
const library = read('pages/Library.svelte');

test('rail toggle looks like the other entries', () => {
  const m = markupOf(rail);
  const at = m.indexOf('class="app toggle"');
  assert.ok(at >= 0, 'class app toggle');
  const el = m.slice(at, m.indexOf('</button>', at));
  assert.match(el, /<span class="icon"[^>]*>\s*<Icon name="panel"/);
  assert.match(el, /<span class="label"/);
  assert.match(el, /class:hide=\{!wide\}/);
  assert.match(el, /wide[^}]*Collapse[^}]*Expand|wide[^}]*Expand[^}]*Collapse/);
  assert.match(el, /title=\{wide \? 'Collapse' : 'Expand'\}/);
  const toggle = find(rules(styleOf(rail)), (s) => s === '.toggle');
  assert.ok(toggle.length > 0);
  assert.doesNotMatch(toggle, /place-items/);
  assert.doesNotMatch(toggle, /display\s*:\s*grid/);
});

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

test('library toolbar collapses into the actions menu when space is short', () => {
  const m = markupOf(library);
  const at = m.indexOf('<Menu label="Actions" icon="more"');
  assert.ok(at >= 0);
  assert.ok(m.slice(Math.max(0, at - 300), at).includes('{#if compact'));
  const line = library.split('\n').find((l) => l.includes('narrow.on') && l.includes('compact') && !l.includes('{#if'));
  assert.ok(line, 'compact line in script');
  const t = line.match(/<\s*(\d+)/);
  assert.ok(t, 'threshold in px');
  assert.ok(Number(t[1]) >= 700 && Number(t[1]) <= 1000);
});
