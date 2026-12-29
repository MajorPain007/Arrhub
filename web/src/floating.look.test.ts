import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyAfter, markupOf, read, rules, styleOf } from './testkit.ts';

function withoutMedia(css: string): string {
  let out = css;
  for (let at = out.indexOf('@media'); at >= 0; at = out.indexOf('@media')) {
    const open = out.indexOf('{', at);
    out = out.slice(0, at) + out.slice(open + bodyAfter(out, open).length + 2);
  }
  return out;
}

function phoneMedia(css: string): string {
  const re = /@media\s*\(\s*max-width\s*:\s*768px\s*\)\s*\{/g;
  let out = '';
  for (let m = re.exec(css); m; m = re.exec(css)) out += bodyAfter(css, m.index + m[0].length - 1) + '\n';
  return out;
}

const bodies = (css: string, selector: string) =>
  rules(css).filter((r) => r.selector.split(',').map((s) => s.trim()).includes(selector)).map((r) => r.body).join('\n');

const prop = (body: string, name: string) => body.match(new RegExp(`(?:^|[;\\s])${name}\\s*:\\s*([^;]+);`))?.[1].trim();

function tokens(value: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of value) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (cur) out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function sides(body: string, name: string): { top?: string; right?: string; bottom?: string; left?: string } {
  const t = tokens(prop(body, name) ?? '');
  const s: { top?: string; right?: string; bottom?: string; left?: string } = {};
  if (t.length) {
    s.top = t[0];
    s.right = t[1] ?? t[0];
    s.bottom = t[2] ?? t[0];
    s.left = t[3] ?? t[1] ?? t[0];
  }
  const own = (side: 'top' | 'right' | 'bottom' | 'left') => prop(body, `${name}-${side}`);
  for (const side of ['top', 'right', 'bottom', 'left'] as const) s[side] = own(side) ?? s[side];
  return s;
}

const appCss = read('app.css');
const rootBody = bodies(appCss, ':root');
const rootVar = (name: string) => rootBody.match(new RegExp(`${name}\\s*:\\s*([^;]+);`))?.[1].trim();

const files = {
  sidebar: read('components/Sidebar.svelte'),
  header: read('components/Header.svelte'),
  shell: read('Shell.svelte'),
};
const styles = {
  sidebar: styleOf(files.sidebar),
  header: styleOf(files.header),
  shell: styleOf(files.shell),
};

const tagWithFloat = (markup: string, tag: string, cls: string) =>
  new RegExp(`<${tag}\\b[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>`).exec(markup)?.[0] ?? '';
const hasFloat = (tagText: string) => /class="[^"]*\bfloat\b/.test(tagText);

const surfaces: { name: string; css: string; selectors: string[] }[] = [
  { name: 'sidebar', css: styles.sidebar, selectors: ['.side'] },
  { name: 'header', css: styles.header, selectors: ['header'] },
];

const surfaceBodies = (css: string, selectors: string[]) =>
  selectors.map((s) => bodies(css, s) + '\n' + bodies(phoneMedia(css), s)).join('\n');

test('K1: app.css defines the shared float variables in :root', () => {
  assert.equal(rootVar('--float-gap'), '8px');
  assert.equal(rootVar('--float-radius'), '14px');
  const phone = rootVar('--float-radius-phone');
  assert.ok(phone, '--float-radius-phone missing');
  assert.ok(Number(phone.match(/^(\d+(?:\.\d+)?)px$/)?.[1] ?? 0) >= 24, `phone radius ${phone}`);
});

test('K1: --float-shadow is a real drop shadow with blur', () => {
  const shadow = rootVar('--float-shadow');
  assert.ok(shadow, '--float-shadow missing');
  const layer = /(?:^|,)\s*(?!inset)-?[\d.]+(?:px)?\s+-?[\d.]+(?:px)?\s+([\d.]+)px/.exec(shadow);
  assert.ok(layer && Number(layer[1]) > 0, `no blurred outer shadow in ${shadow}`);
});

test('K1: global .float class sets border, radius, glass, blur, edge and shadow', () => {
  const body = bodies(withoutMedia(appCss), '.float');
  assert.ok(body, '.float rule missing');
  assert.match(body, /border\s*:\s*1px\s+solid/);
  assert.match(body, /border-radius\s*:\s*var\(--float-radius\)/);
  assert.match(body, /background(-color)?\s*:[^;]*(var\(--glass|rgba?\()/);
  assert.match(body, /backdrop-filter\s*:/);
  assert.match(body, /box-shadow\s*:[^;]*var\(--lg-edge\)/);
  assert.match(body, /box-shadow\s*:[^;]*var\(--float-shadow\)/);
  assert.doesNotMatch(body, /--lg-shine/);
});

test('K1: sidebar carries the float class', () => {
  assert.ok(hasFloat(tagWithFloat(markupOf(files.sidebar), 'nav', 'side')), '<nav class="side"> needs float');
});

test('K1: header carries the float class', () => {
  assert.match(markupOf(files.header), /<header\b[^>]*class="[^"]*\bfloat\b/);
});

for (const s of surfaces) {
  test(`K1: ${s.name} has no own px radius`, () => {
    const body = surfaceBodies(s.css, s.selectors);
    for (const m of body.matchAll(/border-radius\s*:\s*([^;]+);/g)) assert.doesNotMatch(m[1], /\d+(\.\d+)?px/, `radius ${m[1]}`);
  });

  test(`K1: ${s.name} has no own backdrop-filter`, () => {
    assert.doesNotMatch(surfaceBodies(s.css, s.selectors), /backdrop-filter/);
  });
}

test('K2: header rule has no border-bottom and floats with var(--float-gap) margin', () => {
  const body = bodies(withoutMedia(styles.header), 'header');
  assert.doesNotMatch(body, /border-bottom/);
  const m = sides(body, 'margin');
  assert.ok(m.top && m.left && m.right, 'margin on header');
  assert.match(m.top ?? '', /var\(--float-gap\)/);
  assert.match(m.left ?? '', /var\(--float-gap\)/);
  assert.match(m.right ?? '', /var\(--float-gap\)/);
});

test('K2: shell adds no extra spacing around the main column', () => {
  const css = withoutMedia(styles.shell);
  for (const sel of ['.shell', '.main']) {
    const body = bodies(css, sel);
    assert.doesNotMatch(body, /(^|[;\s])(padding|margin|gap)[\w-]*\s*:/, `${sel} must not add spacing`);
  }
});

test('K2: sidebar spacing comes from var(--float-gap), not var(--s2)', () => {
  const margin = prop(bodies(withoutMedia(styles.sidebar), '.side'), 'margin');
  assert.ok(margin, 'margin on .side');
  assert.match(margin, /var\(--float-gap\)/);
  assert.doesNotMatch(margin, /var\(--s2\)/);
});

test('K6: phone header is round with the phone radius', () => {
  const body = bodies(phoneMedia(styles.header), 'header');
  assert.match(body, /border-radius\s*:\s*var\(--float-radius-phone\)/);
});

test('K6: phone header keeps a var(--float-gap) margin at the sides', () => {
  const m = sides(bodies(phoneMedia(styles.header), 'header'), 'margin');
  assert.match(m.left ?? '', /var\(--float-gap\)/);
  assert.match(m.right ?? '', /var\(--float-gap\)/);
});

for (const s of surfaces) {
  test(`K7: ${s.name} has no hard 14px or 8px`, () => {
    assert.doesNotMatch(surfaceBodies(s.css, s.selectors), /(?<![\d.])(14|8)px/);
  });
}

test('K7: shell has no hard 14px or 8px', () => {
  assert.doesNotMatch(styles.shell, /(?<![\d.])(14|8)px/);
});
