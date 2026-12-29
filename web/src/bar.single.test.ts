import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desktopRules, markupOf, phoneRules, read, styleOf } from './testkit.ts';

const pick = (rs: { selector: string; body: string }[], names: string[]) =>
  rs.filter((r) => r.selector.split(',').some((s) => names.includes(s.trim()))).map((r) => r.body).join('\n');

const headerSrc = read('components/Header.svelte');
const toolbarSrc = read('components/Toolbar.svelte');
const searchSrc = read('components/SearchBox.svelte');

const headerEl = (() => {
  const m = markupOf(headerSrc);
  const open = m.indexOf('<header');
  return { open: m.slice(open, m.indexOf('>', open) + 1), all: m.slice(open, m.indexOf('</header>') + 9) };
})();
const headerClass = headerEl.open.match(/class="([^"]+)"/)?.[1].split(/\s+/) ?? [];
const headerSelectors = ['header', ...headerClass.map((c) => `.${c}`)];

function importedComponents(src: string): string[] {
  return [...src.matchAll(/import\s+\w+\s+from\s+'\.\/([\w]+\.svelte)'/g)].map((m) => read(`components/${m[1]}`));
}

test('on the desktop the toolbar draws no glass row of its own', () => {
  const css = styleOf(toolbarSrc);
  const desk = desktopRules(css).map((r) => r.body).join('\n');
  assert.doesNotMatch(desk, /position\s*:\s*sticky/);
  assert.doesNotMatch(desk, /backdrop-filter/);
  assert.doesNotMatch(desk, /var\(--glass\)|var\(--lg-shine\)|var\(--lg-edge\)/);
  assert.doesNotMatch(desk, /border-bottom\s*:\s*1px/);
});

test('there is exactly one header bar and it floats without a bottom border', () => {
  const sources = [markupOf(read('Shell.svelte')), markupOf(headerSrc), markupOf(toolbarSrc)];
  const count = sources.map((s) => (s.match(/<header\b/g) ?? []).length).reduce((a, b) => a + b, 0);
  assert.equal(count, 1);
  const desk = pick(desktopRules(styleOf(headerSrc)), headerSelectors);
  assert.match(markupOf(headerSrc), /<header class="float"/);
  assert.doesNotMatch(desk, /border-bottom/);
});

test('the header bar is one line of fixed height and stays glass', () => {
  const desk = pick(desktopRules(styleOf(headerSrc)), headerSelectors);
  assert.match(desk, /flex-wrap\s*:\s*nowrap/);
  assert.match(desk, /height\s*:[^;]*var\(--header\)/);
  assert.match(markupOf(headerSrc), /<header class="float"/);
});

test('overflow in the toolbar goes through fitCount and roomFor and follows the size', () => {
  const src = toolbarSrc;
  assert.match(src, /fitCount\(/);
  assert.match(src, /roomFor\(/);
  assert.match(src, /new ResizeObserver\(/);
  assert.match(src, /lib\/toolbar\.ts/);
  assert.match(src, /label="More"|<Menu\b[^>]*icon="more"/);
});

test('the title search can shrink on the desktop', () => {
  const desk = pick(desktopRules(styleOf(searchSrc)), ['.search']);
  assert.match(desk, /flex\s*:\s*[0-9.]+\s+[1-9][0-9.]*\b|flex-shrink\s*:\s*[1-9]/);
  assert.match(desk, /min-width\s*:/);
});

test('the all-apps search turns into an icon when there is little room', () => {
  assert.match(markupOf(searchSrc), /class="[^"]*\blupe\b/);
  const css = styleOf(searchSrc);
  const container = /@container[^{]*\(\s*(max|min)-width/.test(css);
  const stateClass = /class:(compact|icon|iconly|small|narrow|tight|collapsed)\b/.test(markupOf(searchSrc));
  const observed = /ResizeObserver/.test(searchSrc);
  const desk = pick(desktopRules(css), ['.lupe']);
  const alwaysHidden = /display\s*:\s*none/.test(desk) && !container && !stateClass && !observed;
  assert.ok(!alwaysHidden, 'the icon form is never reachable on the desktop');
  assert.ok(container || stateClass || observed, 'something must switch between the box and the icon');
});

test('the title is cut, not wrapped, and keeps a readable minimum', () => {
  const h1 = pick(desktopRules(styleOf(headerSrc)), ['h1']);
  assert.match(h1, /white-space\s*:\s*nowrap/);
  assert.match(h1, /text-overflow\s*:\s*ellipsis/);
  const ch = h1.match(/min-width\s*:\s*(\d+)ch/);
  assert.ok(ch ? Number(ch[1]) >= 8 : /overflow\s*:\s*hidden/.test(h1));
});

test('on the phone the large title and the 52 px toolbar row stay', () => {
  const h1 = pick(phoneRules(styleOf(headerSrc)), ['h1']);
  assert.match(h1, /font-size\s*:\s*28px/);
  const bar = pick(phoneRules(styleOf(toolbarSrc)), ['.toolbar']);
  assert.match(bar, /height\s*:\s*calc\(var\(--tap\)\s*\+\s*var\(--s2\)\)/);
});

test('the pages keep using the Toolbar component with a label', () => {
  for (const f of ['pages/Library.svelte', 'pages/Wanted.svelte', 'pages/Activity.svelte', 'components/Blocklist.svelte']) {
    const m = markupOf(read(f));
    assert.match(m, /<Toolbar\b[\s\S]{0,400}?\blabel=/, f);
  }
});

test('the toolbar is placed into the slot below the header', () => {
  assert.match(markupOf(toolbarSrc), /use:place=\{[^}]*dock\.slot[^}]*\}/);
  assert.match(markupOf(read('Shell.svelte')), /<Header [\s\S]*bind:this=\{dock\.slot\}/);
});

test('the search becomes an icon from the header width', () => {
  assert.match(headerSrc, /let compact = \$derived\([^;]*mode\.search[^;]*\)/);
  assert.match(headerSrc, /let mode = \$derived\(barMode\(barWidth\)\)/);
  assert.match(markupOf(headerSrc), /<SearchBox[^>]*\{compact\}/);
  const css = desktopRules(styleOf(searchSrc));
  assert.match(pick(css, ['.search.compact .box']), /display\s*:\s*none/);
  assert.match(pick(css, ['.search.compact .lupe']), /display\s*:\s*inline-flex/);
});

test('the title search of the library gives way on narrow bars', () => {
  const css = styleOf(read('pages/Library.svelte'));
  assert.match(css, /@container bar \(max-width:\s*\d+px\)\s*\{\s*\.search\s*\{[^}]*display\s*:\s*none/);
});
