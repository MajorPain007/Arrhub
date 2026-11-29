import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const markupOf = (s: string) => s.slice(0, s.indexOf('<style'));
const styleOf = (s: string) => s.slice(s.indexOf('>', s.indexOf('<style')) + 1);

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

function mediaBlocks(css: string): { query: string; css: string }[] {
  const out: { query: string; css: string }[] = [];
  const re = /@media([^{]*)\{/g;
  for (let m = re.exec(css); m; m = re.exec(css)) out.push({ query: m[1].trim(), css: bodyAfter(css, m.index + m[0].length - 1) });
  return out;
}

function withoutMedia(css: string): string {
  let out = css;
  for (const b of mediaBlocks(css)) out = out.replace(`@media ${b.query} {${b.css}}`, '');
  return out;
}

const isPhone = (q: string) => /max-width\s*:\s*768px/.test(q);

function desktopRules(css: string): { selector: string; body: string }[] {
  const base = rules(withoutMedia(css));
  const extra = mediaBlocks(css).filter((b) => !isPhone(b.query)).flatMap((b) => rules(b.css));
  return [...base, ...extra];
}

function phoneRules(css: string): { selector: string; body: string }[] {
  return mediaBlocks(css).filter((b) => isPhone(b.query)).flatMap((b) => rules(b.css));
}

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

test('the toolbar content is shown inside the single header bar, between title and search', () => {
  const all = headerEl.all;
  const h1 = all.indexOf('<h1');
  const search = all.indexOf('<SearchBox');
  const badge = all.indexOf('<ActivityBadge');
  const tools = all.search(/<Toolbar\b|<Segment\b|\{@render\b|<svelte:component|<ToolbarSlot|<Tools\b|bind:this=\{dock\.slot\}/);
  assert.ok(h1 >= 0 && search > h1 && badge > search, 'title, search and downloads badge in that order');
  assert.ok(tools > h1 && tools < search, 'toolbar content sits after the title and before the search');
});

test('there is exactly one header bar and it floats without a bottom border', () => {
  const sources = [markupOf(read('Shell.svelte')), markupOf(headerSrc), markupOf(toolbarSrc), markupOf(read('components/PageTabs.svelte'))];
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

test('overflow in the header goes through fitCount and roomFor and follows the size', () => {
  const docked = /bind:this=\{dock\.slot\}/.test(headerSrc) && /use:place/.test(toolbarSrc);
  const src = [headerSrc, ...importedComponents(headerSrc), ...(docked ? [toolbarSrc] : [])].join('\n');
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

test('the pages keep using the Toolbar component with label and segments', () => {
  for (const f of ['pages/Library.svelte', 'pages/Wanted.svelte', 'pages/Activity.svelte', 'pages/Add.svelte', 'components/Blocklist.svelte', 'pages/ManualImport.svelte']) {
    const m = markupOf(read(f));
    assert.match(m, /<Toolbar\b[\s\S]{0,400}?\blabel=/, f);
    assert.match(m, /<Toolbar\b[\s\S]{0,400}?\{segments\}/, f);
  }
});

test('the toolbar is placed into the slot of the header on the desktop', () => {
  assert.match(markupOf(toolbarSrc), /use:place=\{[^}]*dock\.slot[^}]*\}/);
  assert.match(markupOf(headerSrc), /bind:this=\{dock\.slot\}/);
});

test('the search becomes an icon from the header width, earlier when the page has tools', () => {
  assert.match(headerSrc, /let compact = \$derived\([^;]*dock\.tools[^;]*width[^;]*\)|let compact = \$derived\([^;]*width[^;]*dock\.tools[^;]*\)/);
  assert.match(markupOf(headerSrc), /<SearchBox[^>]*\{compact\}/);
  const css = desktopRules(styleOf(searchSrc));
  assert.match(pick(css, ['.search.compact .box']), /display\s*:\s*none/);
  assert.match(pick(css, ['.search.compact .lupe']), /display\s*:\s*inline-flex/);
});

test('the title search of the library gives way on narrow bars', () => {
  const css = styleOf(read('pages/Library.svelte'));
  assert.match(css, /@container bar \(max-width:\s*\d+px\)\s*\{\s*\.search\s*\{[^}]*display\s*:\s*none/);
});
