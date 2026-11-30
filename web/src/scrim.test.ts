import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { markupOf, read, rules, styleOf } from './testkit.ts';

const css = read('app.css');
const all = rules(css);

const svelte = (dir: string) =>
  readdirSync(new URL(dir, import.meta.url)).filter((f) => f.endsWith('.svelte')).map((f) => `${dir}${f}`);

test('--scrim is defined exactly once in app.css and is no gradient', () => {
  const defs = [...css.matchAll(/(?<![\w-])--scrim\s*:\s*([^;]+);/g)];
  assert.equal(defs.length, 1);
  assert.ok(!defs[0][1].includes('gradient('));
  assert.match(defs[0][1].trim(), /^rgba\(/);
});

test('the .scrim rules use var(--scrim) and no gradient or own colour', () => {
  const found = all.filter((r) => /\.scrim(::before)?$/.test(r.selector.trim()));
  assert.ok(found.length > 0, 'no .scrim rule in app.css');
  for (const r of found) {
    assert.ok(r.body.includes('var(--scrim)'), r.selector);
    assert.ok(!r.body.includes('gradient('), r.selector);
    assert.ok(!r.body.includes('rgba('), r.selector);
  }
});

test('components and pages never define --scrim or colour a scrim rule', () => {
  const bad: string[] = [];
  for (const f of [...svelte('components/'), ...svelte('pages/')]) {
    const style = styleOf(read(f));
    if (/(?<![\w-])--scrim\s*:/.test(style)) bad.push(`${f}: defines --scrim`);
    for (const r of rules(style)) if (r.selector.includes('scrim') && r.body.includes('rgba(')) bad.push(`${f}: ${r.selector}`);
  }
  assert.deepEqual(bad, []);
});

test('the dense text areas carry the scrim class', () => {
  const files = ['components/Dialog.svelte', 'pages/Detail.svelte', 'pages/Library.svelte', 'pages/Activity.svelte', 'pages/ActivityHistory.svelte', 'pages/Wanted.svelte'];
  const missing = files.filter((f) => !/(?<![\w-])scrim(?![\w-])/.test(markupOf(read(f))));
  assert.deepEqual(missing, []);
});

test('.list and the phone cards in app.css get the scrim', () => {
  const hit = (re: RegExp) => all.some((r) => re.test(r.selector) && (r.selector.includes('scrim') || r.body.includes('var(--scrim)')));
  assert.ok(hit(/\.list(?![\w-])/), '.list has no scrim');
  assert.ok(hit(/\.list tbody tr/), '.list tbody tr has no scrim');
});

test('backdrop and ambient layers never carry a scrim', () => {
  for (const f of ['components/Backdrop.svelte', 'components/Ambient.svelte']) assert.ok(!read(f).includes('scrim'), f);
});
