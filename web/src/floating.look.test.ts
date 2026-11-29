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
  library: read('pages/Library.svelte'),
  bottom: read('components/BottomNav.svelte'),
  shell: read('Shell.svelte'),
};
const styles = {
  sidebar: styleOf(files.sidebar),
  header: styleOf(files.header),
  library: styleOf(files.library),
  bottom: styleOf(files.bottom),
  shell: styleOf(files.shell),
};

const tagWithFloat = (markup: string, tag: string, cls: string) =>
  new RegExp(`<${tag}\\b[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>`).exec(markup)?.[0] ?? '';
const hasFloat = (tagText: string) => /class="[^"]*\bfloat\b/.test(tagText);

const surfaces: { name: string; css: string; selectors: string[] }[] = [
  { name: 'sidebar', css: styles.sidebar, selectors: ['.side'] },
  { name: 'header', css: styles.header, selectors: ['header'] },
  { name: 'library footer', css: styles.library, selectors: ['.foot'] },
  { name: 'bottom nav', css: styles.bottom, selectors: ['.dock', 'nav'] },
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

test('K1: global .float class sets border, radius, glass, blur, edge, shine and shadow', () => {
  const body = bodies(withoutMedia(appCss), '.float');
  assert.ok(body, '.float rule missing');
  assert.match(body, /border\s*:\s*1px\s+solid/);
  assert.match(body, /border-radius\s*:\s*var\(--float-radius\)/);
  assert.match(body, /background(-color)?\s*:[^;]*(var\(--glass|rgba?\()/);
  assert.match(body, /backdrop-filter\s*:/);
  assert.match(body, /box-shadow\s*:[^;]*var\(--lg-edge\)/);
  assert.match(body, /box-shadow\s*:[^;]*var\(--float-shadow\)/);
  assert.match(body, /background-image\s*:[^;]*var\(--lg-shine\)/);
});

test('K1: sidebar carries the float class', () => {
  assert.ok(hasFloat(tagWithFloat(markupOf(files.sidebar), 'nav', 'side')), '<nav class="side"> needs float');
});

test('K1: header carries the float class', () => {
  assert.match(markupOf(files.header), /<header\b[^>]*class="[^"]*\bfloat\b/);
});

test('K1: library footer carries the float class', () => {
  assert.ok(hasFloat(tagWithFloat(markupOf(files.library), 'footer', 'foot')), '<footer class="foot"> needs float');
});

test('K1: bottom dock carries the float class', () => {
  assert.ok(hasFloat(tagWithFloat(markupOf(files.bottom), 'div', 'dock')), '<div class="dock"> needs float');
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

test('K3: library footer has no single border-top and no negative side margin', () => {
  const body = bodies(withoutMedia(styles.library), '.foot');
  assert.doesNotMatch(body, /border-top/);
  const m = sides(body, 'margin');
  assert.doesNotMatch(m.left ?? '', /calc\(\s*var\(--s4\)\s*\*\s*-1\s*\)|^-/);
  assert.doesNotMatch(m.right ?? '', /calc\(\s*var\(--s4\)\s*\*\s*-1\s*\)|^-/);
});

test('K3: library footer stays sticky and is pushed down by margin auto', () => {
  const body = bodies(withoutMedia(styles.library), '.foot');
  assert.match(body, /position\s*:\s*sticky/);
  assert.match(body, /bottom\s*:/);
  assert.match(body, /margin-top\s*:\s*auto|margin\s*:\s*auto\b|margin-block-start\s*:\s*auto/);
  assert.equal(sides(body, 'margin').top, 'auto');
});

test('K4: bottom nav floats away from the screen edges on the phone', () => {
  const phone = phoneMedia(styles.bottom);
  const body = bodies(phone, 'nav') + '\n' + bodies(phone, '.dock');
  assert.match(prop(body, 'left') ?? '', /var\(--float-gap\)/);
  assert.match(prop(body, 'right') ?? '', /var\(--float-gap\)/);
  assert.match(prop(body, 'bottom') ?? '', /var\(--safe-bottom\)/);
  assert.match(prop(body, 'bottom') ?? '', /var\(--float-gap\)/);
});

test('K4: dock uses the phone radius and no single border-top', () => {
  const dock = bodies(phoneMedia(styles.bottom), '.dock');
  assert.match(dock, /border-radius\s*:\s*var\(--float-radius-phone\)/);
  assert.doesNotMatch(dock, /border-top/);
});

test('K4: sheet menu sits above the floating dock', () => {
  const bottom = prop(bodies(phoneMedia(styles.bottom), '.sheet'), 'bottom') ?? '';
  assert.match(bottom, /var\(--bottom-nav\)/);
  assert.match(bottom, /var\(--float-gap\)/);
});

test('K5: phone content padding-bottom reserves nav height, safe area and gaps', () => {
  const body = bodies(phoneMedia(styles.shell), '.content');
  const bottom = sides(body, 'padding').bottom ?? '';
  assert.match(bottom, /var\(--bottom-nav\)/);
  assert.match(bottom, /var\(--safe-bottom\)/);
  assert.match(bottom, /var\(--float-gap\)/);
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
