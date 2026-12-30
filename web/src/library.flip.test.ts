import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdMs, storedView, views } from './lib/library.ts';
import { markupOf, mediaBlocks, read, rules, styleOf } from './testkit.ts';

const source = read('pages/Library.svelte');
const markup = markupOf(source);
const css = styleOf(source);
const all = rules(css);

const branch = (view: string): string => {
  const at = markup.indexOf(`view === '${view}'`, markup.indexOf('{:else if view === \'grid\''));
  assert.ok(at >= 0, `no branch for ${view}`);
  const rest = markup.slice(at);
  const end = rest.search(/\n\s*\{:else( if view ===[^}]*)?\}/);
  return end < 0 ? rest : rest.slice(0, end);
};

const itemClass = (b: string): string[] => {
  const m = b.match(/<(?:div|article|li|section)\b[^>]*\bclass="([^"]*)"[^>]*\bid="item-\{i\.id\}"/) ?? b.match(/<(?:div|article|li|section)\b[^>]*\bid="item-\{i\.id\}"[^>]*\bclass="([^"]*)"/);
  assert.ok(m, 'no element with class and id="item-{i.id}"');
  return m[1].split(/\s+/).filter((c) => c && !c.includes('{') && !c.includes('}'));
};

const mentions = (selector: string, cls: string) => new RegExp(`\\.${cls}(?![\\w-])`).test(selector);
const own = () => itemClass(branch('flip')).filter((c) => c !== 'scrim');
const forItem = (rs: { selector: string; body: string }[]) => rs.filter((r) => own().some((c) => mentions(r.selector, c)));
const hoverMedia = mediaBlocks(css).filter((b) => /hover\s*:\s*hover/.test(b.query));
const reducedMedia = mediaBlocks(css).filter((b) => /prefers-reduced-motion\s*:\s*reduce/.test(b.query));
const reducedRules = reducedMedia.flatMap((b) => rules(b.css));

test('flip is a view after glass with the label Flip', () => {
  assert.deepEqual(views.map((v) => v.key).slice(5), ['glass', 'flip', 'shelf']);
  assert.equal(views.find((v) => v.key === 'flip')?.label, 'Flip');
  assert.equal(storedView('flip'), 'flip');
});

test('the hold time is 450 ms', () => {
  assert.equal(holdMs, 450);
});

test('flip: own branch with the link to the detail page and the id for the jump bar', () => {
  const b = branch('flip');
  assert.match(b, /href=\{href\(i\)\}/);
  assert.match(b, /id="item-\{i\.id\}"/);
  assert.match(b, /\{#each visible as i \(i\.id\)\}/);
});

test('flip: bulk edit checkbox with its label', () => {
  const b = branch('flip');
  assert.match(b, /\{#if selecting\}/);
  assert.match(b, /type="checkbox"/);
  assert.match(b, /aria-label=\{t\('files\.select', \{ name: i\.title \}\)\}/);
  assert.match(b, /checked=\{selected\.includes\(i\.id\)\}/);
  assert.match(b, /onclick=\{\(e\) => toggle\(i\.id, e\.shiftKey\)\}/);
});

test('flip: is part of the size slider condition', () => {
  assert.match(markup, /let sized = \$derived\([^)]*view === 'flip'/);
});

test('flip: images are lazy or go through Poster, and no raw html is rendered', () => {
  const b = branch('flip');
  const imgs = [...b.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  for (const img of imgs) assert.match(img, /loading="lazy"/, img);
  assert.ok(imgs.length > 0 || /<Poster\b/.test(b), 'no image at all');
  assert.match(b, /<Poster\b/);
  assert.doesNotMatch(b, /\{@html/);
});

test('flip: the item has content-visibility auto and contain-intrinsic-size', () => {
  assert.ok(own().length > 0, 'no own class on the item');
  const body = forItem(all).filter((r) => own().some((c) => r.selector.split(',').some((s) => s.trim() === `.${c}`))).map((r) => r.body).join('\n');
  assert.match(body, /content-visibility\s*:\s*auto/);
  assert.match(body, /contain-intrinsic-size\s*:/);
});

test('flip: the back shows overview, facts, size and progress', () => {
  const b = branch('flip');
  assert.match(b, /i\.overview/);
  assert.match(b, /factsOf\(type, i,/);
  assert.match(b, /progressOf\(type, i[,)]/);
});

test('flip: the back carries the scrim class and a glass background', () => {
  const b = branch('flip');
  const m = [...b.matchAll(/class="([^"]*\bscrim\b[^"]*)"/g)].map((x) => x[1].split(/\s+/).filter((c) => c && c !== 'scrim' && !c.includes('{')));
  assert.ok(m.length > 0, 'no element with the scrim class');
  const classes = m.flat();
  assert.ok(classes.length > 0, 'the scrim element has no own class');
  const body = classes.flatMap((c) => all.filter((r) => r.selector.split(',').some((s) => s.trim() === `.${c}`)).map((r) => r.body)).join('\n');
  assert.match(body, /var\(--glass/);
});

test('flip: the card turns with rotateY only on hover under a hover media query', () => {
  const turning = hoverMedia.flatMap((b) => rules(b.css)).filter((r) => /:hover/.test(r.selector) && /rotateY\(/.test(r.body));
  assert.ok(turning.length > 0, 'no rotateY on hover inside @media (hover: hover)');
  const plain = all.filter((r) => /:hover/.test(r.selector) && /rotateY\(/.test(r.body));
  const inMedia = new Set(turning.map((r) => r.selector + r.body));
  for (const r of plain) assert.ok(inMedia.has(r.selector + r.body), `${r.selector} turns outside the hover media query`);
});

test('flip: focus-within triggers the same turn as hover', () => {
  const rs = all.filter((r) => /:focus-within/.test(r.selector) && /rotateY\(/.test(r.body));
  assert.ok(rs.length > 0, 'no rotateY on :focus-within');
});

test('flip: the turn only uses transform for movement', () => {
  const turn = all.filter((r) => /rotateY\(/.test(r.body));
  for (const r of turn) assert.doesNotMatch(r.body, /(?<![\w-])(?:left|top|width|height|margin[\w-]*)\s*:/, r.selector);
});

test('flip: transitions use the motion variables and only transform or opacity', () => {
  const rs = forItem(all).concat(all.filter((r) => /rotateY\(/.test(r.body)));
  let seen = 0;
  for (const r of rs) {
    for (const m of r.body.matchAll(/(?<![\w-])transition\s*:\s*([^;]+)/g)) {
      seen++;
      assert.match(m[1], /var\(--dur/, r.selector);
      assert.match(m[1], /var\(--ease/, r.selector);
      for (const p of m[1].split(/,(?![^(]*\))/).map((x) => x.trim().split(/\s+/)[0])) assert.match(p, /^(transform|opacity|none)$/, r.selector);
    }
  }
  assert.ok(seen > 0, 'no transition on the flip card');
});

test('flip: no blur filter and no backdrop-filter on the card or its faces', () => {
  const scoped = all.filter((r) => /rotateY\(|content-visibility/.test(r.body) || forItem([r]).length > 0);
  for (const r of scoped) assert.doesNotMatch(r.body, /backdrop-filter|filter\s*:[^;]*blur/, r.selector);
});

test('flip: reduced motion does not turn but swaps the faces by opacity', () => {
  assert.ok(reducedMedia.length > 0, 'no @media (prefers-reduced-motion: reduce) in Library.svelte');
  const rs = forItem(reducedRules).concat(reducedRules.filter((r) => /:hover|:focus-within/.test(r.selector) && /opacity/.test(r.body)));
  assert.ok(rs.length > 0, 'no flip rule in the reduced motion block');
  for (const r of reducedRules) assert.doesNotMatch(r.body, /rotateY\(\s*(?!0)[-\d.]+/, r.selector);
  assert.ok(reducedRules.some((r) => /opacity\s*:/.test(r.body) && /:hover|:focus-within/.test(r.selector)), 'no opacity swap on hover or focus');
  assert.ok(reducedRules.some((r) => /transform\s*:\s*none/.test(r.body)), 'the card keeps its turn');
});

test('flip: long press uses pointer events and cleans up', () => {
  const b = branch('flip');
  assert.match(b, /onpointerdown=/);
  assert.match(b, /onpointerup=/);
  assert.match(b, /onpointercancel=/);
  assert.match(b, /onpointerleave=/);
});

test('flip: the wait comes from holdMs and nothing hard codes 450', () => {
  assert.match(source, /holdMs/);
  assert.match(source, /import\s*\{[^}]*\bholdMs\b[^}]*\}\s*from\s*'\.\.\/lib\/library\.ts'/);
  assert.doesNotMatch(source, /\b450\b/);
});

test('flip: a long press does not click the link and the context menu is suppressed', () => {
  const b = branch('flip');
  assert.match(b, /onclick=/);
  assert.match(b, /oncontextmenu=/);
  assert.match(source, /preventDefault\(\)/);
});

test('flip: existing views are still there', () => {
  for (const v of ['grid', 'overview', 'fanart', 'banner', 'glass']) assert.match(markup, new RegExp(`view === '${v}'`));
});

test('flip: a long press turn is released by the next press elsewhere and on a view change', () => {
  assert.match(markup, /<svelte:window[^>]*onpointerdown=/);
  assert.match(source, /held = null/);
});

test('flip: the context menu is only suppressed for touch', () => {
  assert.match(branch('flip'), /oncontextmenu=\{\(e\) => touch && e\.preventDefault\(\)\}/);
});
