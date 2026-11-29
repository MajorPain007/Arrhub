import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function style(page: string): string {
  const src = readFileSync(new URL(`pages/${page}.svelte`, import.meta.url), 'utf8');
  return src.slice(src.indexOf('<style'));
}

function bodyAfter(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

function topLevelRules(css: string): { selector: string; body: string }[] {
  const out: { selector: string; body: string }[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const selector = css.slice(i, open).trim().replace(/^[^{}]*\}/, '').trim();
    const body = bodyAfter(css, open);
    if (!selector.startsWith('@')) out.push({ selector, body });
    i = open + body.length + 2;
  }
  return out;
}

for (const page of ['Dashboard', 'Activity', 'Detail']) {
  test(`${page} page uses the full width like Library`, () => {
    const rules = topLevelRules(style(page)).filter((r) => /(^|[\s,])\.page\b/.test(r.selector));
    assert.ok(rules.length > 0, 'no .page rule found');
    for (const r of rules) assert.doesNotMatch(r.body, /max-width/, r.selector);
  });
}
