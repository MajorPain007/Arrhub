import { test } from 'node:test';
import assert from 'node:assert/strict';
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

const bodyOf = (cls: string): string => all.filter((r) => r.selector.split(',').some((s) => s.trim() === `.${cls}` || s.trim().startsWith(`.${cls}:`) || s.trim().endsWith(` .${cls}`))).map((r) => r.body).join('\n');

const views = ['banner', 'glass'] as const;

for (const v of views) {
  test(`${v}: has its own branch with the title as a link and the item id for the jump bar`, () => {
    const b = branch(v);
    assert.match(b, /href=\{href\(i\)\}/);
    assert.match(b, /id="item-\{i\.id\}"/);
    assert.match(b, /\{#each visible as i \(i\.id\)\}/);
  });

  test(`${v}: has the bulk edit checkbox with its label`, () => {
    const b = branch(v);
    assert.match(b, /\{#if selecting\}/);
    assert.match(b, /type="checkbox"/);
    assert.match(b, /aria-label=\{t\('files\.select', \{ name: i\.title \}\)\}/);
    assert.match(b, /checked=\{selected\.includes\(i\.id\)\}/);
    assert.match(b, /onclick=\{\(e\) => toggle\(i\.id, e\.shiftKey\)\}/);
  });

  test(`${v}: the item element carries the scrim class`, () => {
    assert.ok(itemClass(branch(v)).includes('scrim'), itemClass(branch(v)).join(' '));
  });

  test(`${v}: images are lazy or go through Poster, and no raw html is rendered`, () => {
    const b = branch(v);
    const imgs = [...b.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    for (const img of imgs) assert.match(img, /loading="lazy"/, img);
    assert.ok(imgs.length > 0 || /<Poster\b/.test(b), 'no image at all');
    assert.doesNotMatch(b, /\{@html/);
  });

  test(`${v}: the item class has content-visibility auto and contain-intrinsic-size`, () => {
    const classes = itemClass(branch(v)).filter((c) => c !== 'scrim');
    assert.ok(classes.length > 0, 'no own class on the item');
    const body = classes.map(bodyOf).join('\n');
    assert.match(body, /content-visibility\s*:\s*auto/);
    assert.match(body, /contain-intrinsic-size\s*:/);
  });

  test(`${v}: is part of the size slider condition`, () => {
    assert.match(markup, new RegExp(`let sized = \\$derived\\([^)]*view === '${v}'`));
  });
}

test('banner: uses bannerUrl, logoUrl, nextOf and progress text from the library module', () => {
  const b = branch('banner');
  assert.match(b, /bannerUrl\(/);
  assert.match(b, /logoUrl\(/);
  assert.match(b, /fanartUrl\(|blurUrl\(/);
  assert.match(b, /nextOf\(i\)/);
  assert.match(b, /progressOf\(type, i[,)]/);
  assert.match(b, /i\.banner/);
});

test('banner: shows seasons for series', () => {
  assert.match(branch('banner'), /seasons|factsOf\(/);
});

test('glass: uses the poster, blurUrl and progress', () => {
  const b = branch('glass');
  assert.match(b, /<Poster\b/);
  assert.match(b, /blurUrl\(/);
  assert.match(b, /progressOf\(type, i[,)]/);
  assert.match(b, /\{i\.title\}/);
});

test('fanart: shows the clearlogo when there is one and keeps the title for screen readers and as link', () => {
  const b = branch('fanart');
  assert.match(b, /i\.logo/);
  assert.match(b, /logoUrl\(/);
  assert.match(b, /<img\b[^>]*loading="lazy"/);
  assert.match(b, /<a class="title" href=\{href\(i\)\}|<a[^>]*href=\{href\(i\)\}[^>]*class="[^"]*title/);
  assert.match(b, /\{i\.title\}/);
});

test('the glass card puts the ambient shade first, then the glass over the fanart', () => {
  const classes = itemClass(branch('glass')).filter((c) => c !== 'scrim');
  const hits = all.filter((r) => /background/.test(r.body) && /--ambient-shade/.test(r.body) && /--glass/.test(r.body));
  assert.ok(hits.length > 0, 'no background with ambient shade and glass');
  const bg = hits.map((r) => r.body.match(/background(?:-image)?\s*:[^;]+/g)?.find((d) => /--ambient-shade/.test(d)) ?? '').find(Boolean)!;
  assert.ok(bg.indexOf('var(--ambient-shade') < bg.indexOf('var(--glass'), bg);
  assert.ok(classes.length > 0);
});

test('the glass card gets its blur from the small image, not from a css filter', () => {
  assert.doesNotMatch(css, /(?<![\w-])filter\s*:[^;}]*blur\(/);
  assert.doesNotMatch(css, /backdrop-filter\s*:\s*[^;}]*(?<!var\()blur\(/);
});

test('the new views add no per tile backdrop-filter or blur filter', () => {
  const tiles = [...views.flatMap((v) => itemClass(branch(v))), 'cap', 'fcard'].filter((c) => c !== 'scrim');
  for (const c of tiles) assert.doesNotMatch(bodyOf(c), /backdrop-filter|filter\s*:[^;]*blur/, c);
});

test('transitions and animations in the library styles only touch transform and opacity', () => {
  for (const r of all) {
    for (const m of r.body.matchAll(/(?<![\w-])transition(?:-property)?\s*:\s*([^;]+)/g)) {
      const props = m[1].split(',').map((p) => p.trim().split(/\s+/)[0]);
      for (const p of props) assert.match(p, /^(transform|opacity|none)$/, `${r.selector}: ${p}`);
    }
  }
});

test('the glass view and banner view are not removed from the existing views', () => {
  for (const v of ['grid', 'overview', 'fanart']) assert.match(markup, new RegExp(`view === '${v}'`));
  assert.match(markup, /<table class="list"/);
});

test('the glass card stacks canvas, shade with glass, then scrim from the bottom up', () => {
  const z = (sel: string) => Number(all.filter((r) => r.selector === sel).map((r) => r.body.match(/z-index\s*:\s*(-?\d+)/)?.[1]).find(Boolean));
  const canvas = z('.gbg');
  const layer = z('.gcard::after');
  assert.ok(canvas < layer, `${canvas} < ${layer}`);
  assert.ok(layer < -1, 'the scrim of app.css sits at -1');
  assert.match(all.filter((r) => r.selector === '.gcard::after').map((r) => r.body).join(''), /var\(--ambient-shade\)[\s\S]*var\(--glass\)/);
});
