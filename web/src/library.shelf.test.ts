import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storedView, views } from './lib/library.ts';
import { markupOf, read, rules, styleOf } from './testkit.ts';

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
const own = () => itemClass(branch('shelf')).filter((c) => c !== 'scrim');
const forItem = (rs: { selector: string; body: string }[]) => rs.filter((r) => own().some((c) => mentions(r.selector, c)));

test('shelf is the last view with the label Shelf', () => {
  assert.equal(views[views.length - 1].key, 'shelf');
  assert.equal(views[views.length - 1].label, 'Shelf');
  assert.equal(storedView('shelf'), 'shelf');
});

test('shelf: own branch with the title as a link and the id for the jump bar', () => {
  const b = branch('shelf');
  assert.match(b, /href=\{href\(i\)\}/);
  assert.match(b, /id="item-\{i\.id\}"/);
  assert.match(b, /\{#each visible as i \(i\.id\)\}/);
  assert.match(b, /\{i\.title\}/);
});

test('shelf: the title link can take focus', () => {
  const b = branch('shelf');
  const links = [...b.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(links.some((a) => /href=\{href\(i\)\}/.test(a) && !/tabindex="-1"/.test(a)), links.join('\n'));
});

test('shelf: bulk edit checkbox with its label', () => {
  const b = branch('shelf');
  assert.match(b, /\{#if selecting\}/);
  assert.match(b, /type="checkbox"/);
  assert.match(b, /aria-label=\{t\('files\.select', \{ name: i\.title \}\)\}/);
  assert.match(b, /checked=\{selected\.includes\(i\.id\)\}/);
  assert.match(b, /onclick=\{\(e\) => toggle\(i\.id, e\.shiftKey\)\}/);
});

test('shelf: is part of the size slider condition', () => {
  assert.match(markup, /let sized = \$derived\([^)]*view === 'shelf'/);
});

test('shelf: the spine colour comes from the poster through averageRgb and spineOf', () => {
  assert.match(markup, /averageRgb\(/);
  assert.match(markup, /spineOf\(/);
  assert.match(source, /import\s*\{[^}]*\b(averageRgb|spineOf)\b[^}]*\}\s*from\s*'\.\.\/lib\/spine(\.ts)?'/);
  assert.match(branch('shelf'), /<Poster\b/);
});

test('shelf: images are lazy and no raw html is rendered', () => {
  const b = branch('shelf');
  const imgs = [...b.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  for (const img of imgs) assert.match(img, /loading="lazy"/, img);
  assert.doesNotMatch(b, /\{@html/);
});

test('shelf: the item has content-visibility auto and contain-intrinsic-size', () => {
  assert.ok(own().length > 0, 'no own class on the item');
  const body = all.filter((r) => r.selector.split(',').some((s) => own().some((c) => s.trim() === `.${c}`))).map((r) => r.body).join('\n');
  assert.match(body, /content-visibility\s*:\s*auto/);
  assert.match(body, /contain-intrinsic-size\s*:/);
});

test('shelf: the title runs vertically', () => {
  assert.ok(all.some((r) => /writing-mode\s*:\s*vertical-rl/.test(r.body)), 'no writing-mode: vertical-rl');
});

test('shelf: hover and focus-within on the item open the spine with scaleX only', () => {
  for (const state of [':hover', ':focus-within']) {
    const rs = all.filter((r) => r.selector.split(',').some((s) => own().some((c) => new RegExp(`\\.${c}${state}(?![\\w-])`).test(s))));
    assert.ok(rs.length > 0, `no rule for ${state} on the item`);
    const t = rs.map((r) => r.body.match(/(?<![\w-])transform\s*:\s*([^;]+)/)?.[1] ?? '').filter(Boolean);
    assert.ok(t.some((v) => /scaleX\(/.test(v)), `${state}: no scaleX`);
    for (const v of t) assert.doesNotMatch(v, /rotate|translate|skew|scale\(|scaleY|scale3d/, `${state}: ${v}`);
  }
});

test('shelf: transitions use the motion variables and only transform or opacity', () => {
  let seen = 0;
  for (const r of forItem(all)) {
    for (const m of r.body.matchAll(/(?<![\w-])transition\s*:\s*([^;]+)/g)) {
      seen++;
      assert.match(m[1], /var\(--dur/, r.selector);
      assert.match(m[1], /var\(--ease/, r.selector);
      for (const p of m[1].split(/,(?![^(]*\))/).map((x) => x.trim().split(/\s+/)[0])) assert.match(p, /^(transform|opacity|none)$/, r.selector);
    }
  }
  assert.ok(seen > 0, 'no transition on the spine');
});

test('shelf: no blur filter and no backdrop-filter on the spines', () => {
  for (const r of forItem(all)) assert.doesNotMatch(r.body, /backdrop-filter|filter\s*:[^;]*blur/, r.selector);
});

test('shelf: the container clips horizontal overflow', () => {
  const b = branch('shelf');
  const head = b.slice(0, b.indexOf('{#each'));
  const classes = [...head.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c && !c.includes('{'));
  assert.ok(classes.length > 0, 'no container element before the each block');
  const body = classes.flatMap((c) => all.filter((r) => r.selector.split(',').some((s) => s.trim() === `.${c}`)).map((r) => r.body)).join('\n');
  assert.match(body, /overflow-x\s*:\s*clip/);
});

test('shelf: existing views are still there', () => {
  for (const v of ['grid', 'overview', 'fanart', 'banner', 'glass']) assert.match(markup, new RegExp(`view === '${v}'`));
});

test('shelf: the vertical writing mode sits on the title, not on the spine that has to be centred', () => {
  const spine = all.filter((r) => r.selector === '.spine').map((r) => r.body).join('\n');
  assert.doesNotMatch(spine, /writing-mode/);
  assert.match(all.filter((r) => r.selector === '.stitle').map((r) => r.body).join('\n'), /writing-mode\s*:\s*vertical-rl/);
});
