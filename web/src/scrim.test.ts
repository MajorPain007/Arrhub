import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { markupOf, mediaBlocks, phoneRules, read, rules, styleOf, withoutMedia } from './testkit.ts';

const css = read('app.css');
const all = rules(css);

const svelte = (dir: string) =>
  readdirSync(new URL(dir, import.meta.url)).filter((f) => f.endsWith('.svelte')).map((f) => `${dir}${f}`);

const MODE_SELECTORS = [':root', 'html[data-theme="light"]'];
const modeBlocks = () => MODE_SELECTORS.map((sel) => {
  const found = all.filter((r) => r.selector === sel);
  assert.ok(found.length >= 1, `no ${sel} block`);
  return { sel, body: found.map((r) => r.body).join('\n') };
});
const scrimDefs = (text: string) => [...text.matchAll(/(?<![\w-])--scrim\s*:\s*([^;]+);/g)];

test('--scrim is defined once in :root and once in the light block, never as a gradient', () => {
  for (const b of modeBlocks()) {
    const defs = scrimDefs(b.body);
    assert.equal(defs.length, 1, b.sel);
    assert.ok(!defs[0][1].includes('gradient('), b.sel);
    assert.match(defs[0][1].trim(), /^rgba\(/, b.sel);
  }
  assert.equal(scrimDefs(css).length, 2, '--scrim appears outside :root and the light block');
});

test('the light --scrim is white and the :root --scrim is not', () => {
  const [root, light] = modeBlocks().map((b) => scrimDefs(b.body)[0][1].trim());
  assert.match(light, /^rgba\(\s*255\s*,\s*255\s*,\s*255\s*,/);
  assert.doesNotMatch(root, /^rgba\(\s*255\s*,\s*255\s*,\s*255\s*,/);
});

test('no glass level block of either mode defines --scrim', () => {
  const levels = all.filter((r) => /data-glass="[a-z]+"\]?$/.test(r.selector) && !r.selector.includes('data-refract'));
  assert.ok(levels.length >= 8, `found ${levels.length} level blocks`);
  assert.deepEqual(levels.filter((r) => /(?<![\w-])--scrim\s*:/.test(r.body)).map((r) => r.selector), []);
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

const BRACED = '\\{(?:[^{}]|\\{(?:[^{}]|\\{[^{}]*\\})*\\})*\\}';
const ATTR = `\\s+[^\\s=>/{}"']+(?:=(?:"[^"]*"|'[^']*'|${BRACED}|[^\\s>]+))?`;
const openTag = new RegExp(`<([a-zA-Z][\\w-]*)((?:${ATTR})*)\\s*/?>`, 'g');

const scrimTags = (markup: string) =>
  [...markup.matchAll(openTag)]
    .filter((m) => /\sclass="([^"]*)"/.exec(m[2])?.[1].split(/\s+/).includes('scrim'))
    .map((m) => m[1]);

test('the dense text areas have an element with the scrim class', () => {
  const files = ['components/Dialog.svelte', 'pages/Detail.svelte', 'pages/Library.svelte', 'pages/Activity.svelte', 'pages/ActivityHistory.svelte', 'pages/Wanted.svelte'];
  assert.deepEqual(files.filter((f) => scrimTags(markupOf(read(f))).length === 0), []);
  assert.ok(scrimTags(markupOf(read('components/Dialog.svelte'))).includes('dialog'));
});

test('scrimTags ignores comments-like text, class directives and look-alike classes', () => {
  assert.deepEqual(scrimTags('<div class="a scrim b"></div>'), ['div']);
  assert.deepEqual(scrimTags('<div class:scrim={x}></div><p class="scrimmed"></p>scrim'), []);
});

test('background var(--scrim) is set in exactly one rule of app.css', () => {
  const every = [...rules(withoutMedia(css)), ...mediaBlocks(css).flatMap((b) => rules(b.css))];
  assert.equal(every.filter((r) => /background\s*:\s*var\(--scrim\)/.test(r.body)).length, 1);
});

test('a list inside a scrim element gets no second scrim', () => {
  const hide = (r: { selector: string; body: string }) => /display\s*:\s*none/.test(r.body);
  assert.ok(rules(withoutMedia(css)).some((r) => /\.scrim\s[^{]*\.list[^{]*::before/.test(r.selector) && hide(r)), 'no desktop rule');
  assert.ok(phoneRules(css).some((r) => r.selector.includes('.scrim') && r.selector.includes('.list tbody tr::before') && hide(r)), 'no phone rule');
});

test('the table rows get the scrim on the phone only', () => {
  const row = (r: { selector: string }) => r.selector.split(',').some((x) => x.trim() === '.list tbody tr::before');
  const shared = rules(withoutMedia(css)).filter((r) => row(r) && /background\s*:\s*var\(--scrim\)/.test(r.body));
  assert.equal(shared.length, 1, 'the row scrim is not part of the shared rule');
  assert.ok(rules(withoutMedia(css)).some((r) => row(r) && /display\s*:\s*none/.test(r.body)), 'rows keep a scrim on the desktop');
  assert.ok(phoneRules(css).some((r) => r.selector.trim() === '.list tbody tr::before' && /display\s*:\s*block/.test(r.body)), 'rows lose the scrim on the phone');
});

test('the facts, overview and season blocks of the detail page carry the scrim class', () => {
  const tags = scrimTags(markupOf(read('pages/Detail.svelte')));
  for (const t of ['dl', 'p', 'section']) assert.ok(tags.includes(t), t);
  assert.match(read('pages/Detail.svelte'), /<section class="season scrim">/);
});

test('.list and the phone cards in app.css get the scrim', () => {
  const hit = (re: RegExp) => all.some((r) => re.test(r.selector) && (r.selector.includes('scrim') || r.body.includes('var(--scrim)')));
  assert.ok(hit(/\.list(?![\w-])/), '.list has no scrim');
  assert.ok(hit(/\.list tbody tr/), '.list tbody tr has no scrim');
});

test('backdrop and ambient layers never carry a scrim', () => {
  for (const f of ['components/Backdrop.svelte', 'components/Ambient.svelte']) assert.ok(!read(f).includes('scrim'), f);
});
