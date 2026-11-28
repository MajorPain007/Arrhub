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

const find = (rs: { selector: string; body: string }[], test: (s: string) => boolean) => rs.filter((r) => test(r.selector)).map((r) => r.body).join('\n');

const library = read('pages/Library.svelte');
const wanted = read('pages/Wanted.svelte');

test('strip and rail use shortLabels', () => {
  for (const f of ['components/AppStrip.svelte', 'components/AppRail.svelte']) {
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

test('library toolbar is one line on phones with an actions menu', () => {
  const rs = mobile(styleOf(library));
  assert.match(find(rs, (s) => s.endsWith('.toolbar')), /flex-wrap\s*:\s*nowrap/);
  const m = markupOf(library);
  const at = m.indexOf('<Menu label="Actions" icon="more"');
  assert.ok(at >= 0);
  assert.match(m.slice(Math.max(0, at - 200), at), /narrow|\{#if/);
  for (const t of ['Update all', 'RSS Sync', 'Search all']) {
    assert.ok(m.indexOf(t) >= 0 && m.indexOf(t) !== m.indexOf('Actions'), t);
    assert.ok(m.split(t).length > 2, t);
  }
});

test('menu and icon know more', () => {
  assert.match(read('components/Menu.svelte'), /icon:[^;]*'more'/);
  assert.match(read('components/Icon.svelte'), /\bmore\b/);
});

test('wanted bar is one line on phones without heading', () => {
  const rs = mobile(styleOf(wanted));
  assert.match(find(rs, (s) => s.endsWith('.bar')), /flex-wrap\s*:\s*nowrap/);
  assert.match(find(rs, (s) => /(^|[\s>])h2$/.test(s) && s.includes('.bar')), /display\s*:\s*none/);
});

test('the bottom bar does not take the global .bar class, whose bottom margin left a gap below it', () => {
  const nav = read('components/BottomNav.svelte');
  assert.doesNotMatch(markupOf(nav), /class="bar"/);
  assert.match(markupOf(nav), /class="dock"/);
});
