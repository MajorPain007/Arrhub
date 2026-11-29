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

function withoutMedia(css: string): string {
  let out = css;
  for (let at = out.indexOf('@media'); at >= 0; at = out.indexOf('@media')) {
    const open = out.indexOf('{', at);
    out = out.slice(0, at) + out.slice(open + bodyAfter(out, open).length + 2);
  }
  return out;
}

const find = (rs: { selector: string; body: string }[], test: (s: string) => boolean) => rs.filter((r) => test(r.selector)).map((r) => r.body).join('\n');

const sidebar = read('components/Sidebar.svelte');
const appCss = read('app.css');
const markup = markupOf(sidebar);
const style = withoutMedia(styleOf(sidebar));
const rs = rules(style);
const rule = (sel: string) => find(rs, (s) => s === sel);

function token(name: string): string | undefined {
  return appCss.match(new RegExp(`${name}\\s*:\\s*([^;]+);`))?.[1].trim();
}

function px(value: string | undefined, depth = 0): number | undefined {
  if (!value || depth > 4) return undefined;
  const v = value.trim();
  const n = v.match(/^(\d+(?:\.\d+)?)px$/);
  if (n) return Number(n[1]);
  const ref = v.match(/^var\((--[\w-]+)\)$/);
  if (ref) return px(token(ref[1]), depth + 1);
  return undefined;
}

function prop(body: string, name: string): string | undefined {
  return body.match(new RegExp(`(?:^|[;\\s])${name}\\s*:\\s*([^;]+);`))?.[1].trim();
}

test('sidebar floats with at least 8px margin to the window edge', () => {
  const body = rule('.side');
  const margin = prop(body, 'margin');
  assert.ok(margin, 'margin on .side');
  const first = margin.split(/\s+/)[0];
  assert.ok((px(first) ?? 0) >= 8, `margin ${margin}`);
});

test('sidebar has rounded corners of at least 12px', () => {
  const r = prop(rule('.side'), 'border-radius');
  assert.ok(r, 'border-radius on .side');
  assert.ok((px(r.split(/\s+/)[0]) ?? 0) >= 12, `radius ${r}`);
});

test('sidebar has a fine line all around', () => {
  const body = rule('.side');
  assert.match(body, /(^|[;\s])border\s*:\s*1px solid/);
  assert.doesNotMatch(body, /border-right\s*:/);
});

test('sidebar is glass with a light edge', () => {
  const body = rule('.side');
  assert.match(body, /background(-color)?\s*:\s*var\(--glass[\w-]*\)/);
  assert.match(body, /var\(--lg-edge\)|var\(--lg-shine\)/);
});

test('sidebar height accounts for the margin', () => {
  const body = rule('.side');
  const h = prop(body, 'height');
  assert.ok(!h || h !== '100%', 'height 100% with outer margin overflows');
  if (h) assert.match(h, /calc\(/);
});

test('active app row is an accent pill with light text', () => {
  const body = find(rs, (s) => /^\.row\[aria-current='page'\]$/.test(s));
  assert.match(body, /background(-color)?\s*:\s*var\(--acc\)/);
  assert.match(body, /color\s*:\s*(#fff(fff)?\b|white|var\(--on-acc[\w-]*\))/i);
  assert.doesNotMatch(body, /var\(--app\)/);
});

test('active sub item is a translucent accent pill', () => {
  const body = find(rs, (s) => /^\.sub\[aria-current='page'\]$/.test(s));
  assert.match(body, /color-mix\([^)]*var\(--acc\)[^)]*transparent/);
  assert.doesNotMatch(body, /var\(--app\)/);
});

test('app colour is used only on the icon', () => {
  for (const r of rs) {
    if (!/var\(--app\)/.test(r.body)) continue;
    assert.equal(r.selector, '.icon.tinted', `var(--app) in ${r.selector}`);
  }
});

test('sub items are indented like a Finder tree without a vertical line', () => {
  const outline = rule('.outline');
  assert.doesNotMatch(outline, /border-left\s*:/);
  const sub = prop(rule('.sub'), 'padding-left');
  assert.ok(sub, 'padding-left on .sub');
  const calcPx = sub.match(/calc\(.*?(\d+)px/);
  const base = px(sub) ?? (calcPx ? Number(calcPx[1]) : 0);
  assert.ok(base >= 32, `padding-left ${sub}`);
});

test('deep sub items are indented further than sub items', () => {
  const num = (v: string | undefined) => {
    if (!v) return 0;
    const m = v.match(/(\d+(?:\.\d+)?)px/);
    return px(v) ?? (m ? Number(m[1]) : 0);
  };
  const sub = num(prop(rule('.sub'), 'padding-left'));
  const deep = num(prop(rule('.sub.deep'), 'padding-left'));
  assert.ok(deep > sub, `deep ${deep} vs sub ${sub}`);
});

test('status dot sits at the right end of the app row', () => {
  const at = markup.indexOf('class="dot');
  assert.ok(at >= 0, 'dot in markup');
  const label = markup.lastIndexOf('<span class="label"', at);
  assert.ok(label >= 0 && label < at, 'dot after label');
  const iconOpen = markup.lastIndexOf('<span class="icon', at);
  const iconClose = markup.indexOf('</span>', iconOpen);
  assert.ok(iconClose < at, 'dot not inside icon span');
  assert.match(rule('.dot'), /margin-(left|inline-start)\s*:\s*auto/);
});

test('collapsed sidebar keeps the dot as a small mark on the icon', () => {
  const body = find(rs, (s) => s === '.shut .dot');
  assert.match(body, /position\s*:\s*absolute/);
});

test('section headings are small, grey and not uppercase', () => {
  const body = rule('.head');
  assert.match(body, /(^|[;\s])color\s*:\s*var\(--dim\)/);
  assert.doesNotMatch(body, /text-transform\s*:\s*uppercase/);
  const size = prop(body, 'font-size');
  assert.ok(size, 'font-size on .head');
  const fs = px(size);
  assert.ok(fs !== undefined && fs <= (px('var(--fs-s)') ?? 12), `font-size ${size}`);
});

test('bottom entries use the same row class as the top', () => {
  const foot = markup.slice(markup.indexOf('class="foot"'));
  assert.match(foot, /@render entry\(e\)/);
  assert.match(foot, /class="row toggle"/);
  assert.match(markup, /<a class="row" href=\{e\.href\}/);
});

test('bottom area has no background of its own', () => {
  assert.doesNotMatch(rule('.foot'), /background/);
});

test('the row does not overwrite the app colour that the app wrapper sets', () => {
  assert.doesNotMatch(rule('.row'), /--app\s*:/);
});
