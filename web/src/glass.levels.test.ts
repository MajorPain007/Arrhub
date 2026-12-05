import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { composite, contrast } from './lib/contrast.ts';
import { read, rules } from './testkit.ts';

const css = read('app.css');
const all = rules(css);
const LEVELS = ['off', 'medium', 'strong', 'liquid'] as const;
const sel = (level: string) => `html[data-glass="${level}"]`;

function vars(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(?<![\w-])(--[\w-]+)\s*:\s*([^;]+);?/g)) out[m[1]] = m[2].trim();
  return out;
}

const blockOf = (level: string) => {
  const found = all.filter((r) => r.selector === sel(level));
  assert.equal(found.length, 1, `exactly one block ${sel(level)}`);
  return found[0].body;
};

const rootVars = vars(css.slice(css.indexOf('{', css.search(/:root\s*\{/)) + 1, css.indexOf('}', css.search(/:root\s*\{/))));
const levelVars = (level: string) => (level === 'subtle' ? rootVars : { ...rootVars, ...vars(blockOf(level)) });
const ORDER = ['off', 'subtle', 'medium', 'strong', 'liquid'];
const LIGHT = 'html[data-theme="light"]';
const lightSel = (level: string) => `${LIGHT}[data-glass="${level}"]`;
const oneBlock = (selector: string) => {
  const found = all.filter((r) => r.selector === selector);
  assert.equal(found.length, 1, `exactly one block ${selector}`);
  return found[0].body;
};
const lightVars = (level: string) => ({
  ...levelVars(level),
  ...vars(oneBlock(LIGHT)),
  ...(level === 'subtle' ? {} : vars(oneBlock(lightSel(level)))),
});
const MODES = [
  { mode: 'dark', of: levelVars },
  { mode: 'light', of: lightVars },
];
const COLOURED = ['--glass', '--glass-side', '--glass-rail', '--glass-bar', '--lg-edge', '--float-shadow', '--text-shadow'];

const alpha = (v: string) => Number(v.match(/rgba\([^)]*,\s*([\d.]+)\)/)?.[1]);
const blur = (v: string) => Number(v.match(/blur\(\s*([\d.]+)px\s*\)/)?.[1]);

test('off, medium, strong and liquid each have one block on the html element', () => {
  for (const level of LEVELS) blockOf(level);
});

test('subtle has no block of its own: it is :root', () => {
  assert.equal(all.filter((r) => r.selector === sel('subtle')).length, 0);
});

test('every level block sets only custom properties', () => {
  for (const level of LEVELS) {
    const props = [...blockOf(level).matchAll(/(?:^|;|\{)\s*([a-z-]+)\s*:/g)].map((m) => m[1]);
    assert.ok(props.length > 0, level);
    assert.deepEqual(props.filter((p) => !p.startsWith('--')), [], level);
  }
});

test('glass opacity falls from off over subtle, medium and strong to liquid', () => {
  const a = ORDER.map((l) => alpha(levelVars(l)['--glass']));
  for (const x of a) assert.ok(Number.isFinite(x));
  for (let i = 1; i < a.length; i++) assert.ok(a[i] < a[i - 1], `${ORDER[i]} ${a[i]} not below ${ORDER[i - 1]} ${a[i - 1]}`);
  assert.ok(a[0] >= 0.9, `off ${a[0]}`);
  assert.ok(a[4] <= 0.45, `liquid ${a[4]}`);
  assert.ok(a[2] < a[1] && a[2] > a[4] && a[3] < a[2] && a[3] > a[4]);
});

test('off draws no blur', () => {
  const v = levelVars('off');
  assert.equal(v['--lg-filter'], 'none');
});

test('blur grows from subtle over medium to strong', () => {
  const b = ['subtle', 'medium', 'strong'].map((l) => blur(levelVars(l)['--lg-filter']));
  assert.equal(b[0], 16);
  assert.ok(b[1] > b[0], `medium ${b[1]}`);
  assert.ok(b[2] > b[1], `strong ${b[2]}`);
});

test('liquid glass saturates strongly', () => {
  const s = Number(levelVars('liquid')['--lg-filter'].match(/saturate\(\s*([\d.]+)%\s*\)/)?.[1]);
  assert.ok(s >= 180, `saturate ${s}`);
});

test('liquid glass has bright light edges from several inset shadows', () => {
  const edge = levelVars('liquid')['--lg-edge'];
  assert.ok((edge.match(/inset/g) ?? []).length >= 2, edge);
  const first = Number(edge.match(/inset[^()]*rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([\d.]+)\)/)?.[1]);
  const base = Number(rootVars['--lg-edge'].match(/rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([\d.]+)\)/)?.[1]);
  assert.ok(first > 0.16 && first > base, `first inset alpha ${first}`);
});

const shadeAlpha = (v: string) => alpha(v);

test('--ambient-shade alpha is between 0.5 and 0.6 and --scrim is a light uniform rgba', () => {
  const sh = shadeAlpha(rootVars['--ambient-shade']);
  assert.ok(sh >= 0.5 && sh <= 0.6, `--ambient-shade alpha ${sh}`);
  const sc = rootVars['--scrim'];
  assert.ok(sc, '--scrim is missing in :root');
  assert.match(sc, /^rgba\(/);
  assert.ok(!sc.includes('gradient('));
  const a = alpha(sc);
  assert.ok(a > 0.1 && a <= 0.35, `--scrim alpha ${a}`);
});

test('no glass level overrides --scrim outside 0.1 to 0.35, nor --ambient-shade outside 0.5 to 0.6', () => {
  const bad: string[] = [];
  for (const level of ORDER) {
    const v = levelVars(level);
    const sc = alpha(v['--scrim']);
    if (!(sc > 0.1 && sc <= 0.35)) bad.push(`${level}: --scrim ${sc}`);
    const sh = alpha(v['--ambient-shade']);
    if (!(sh >= 0.5 && sh <= 0.6)) bad.push(`${level}: --ambient-shade ${sh}`);
  }
  assert.deepEqual(bad, []);
});

test('every level of both modes keeps all colours readable on content surfaces, bare scrim and frames over the lightest and darkest background', () => {
  const bad: string[] = [];
  const glassKeys = (v: Record<string, string>) => Object.keys(v).filter((k) => k.startsWith('--glass'));
  for (const { mode, of } of MODES) {
    for (const level of ORDER) {
      const v = of(level);
      for (const bgSource of ['#ffffff', '#000000']) {
        const peak = composite(v['--ambient-shade'], bgSource);
        const tag = `${mode}/${level}/${bgSource}`;
        const scrim = v['--scrim'];
        assert.ok(scrim, `${tag}: --scrim missing`);
        for (const g of glassKeys(v)) {
          const surface = composite(scrim, composite(v[g], peak));
          for (const name of ['--txt', '--dim', '--acc', '--ok', '--warn', '--err']) {
            const c = contrast(v[name], surface);
            if (c < 4.5) bad.push(`${tag}: ${name} on ${g}+scrim ${surface} is ${c.toFixed(2)}`);
          }
        }
        const direct = composite(scrim, peak);
        for (const name of ['--txt', '--dim']) {
          const c = contrast(v[name], direct);
          if (c < 4.5) bad.push(`${tag}: ${name} on bare scrim ${direct} is ${c.toFixed(2)}`);
        }
        for (const g of ['--glass-side', '--glass-rail', '--glass-bar']) {
          const surface = composite(v[g], peak);
          for (const name of ['--txt', '--dim', '--acc']) {
            const c = contrast(v[name], surface);
            if (c < 4.5) bad.push(`${tag}: ${name} on frame ${g} ${surface} is ${c.toFixed(2)}`);
          }
        }
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('light mode has exactly one base block with color-scheme light, the level blocks excluded', () => {
  assert.match(oneBlock(LIGHT), /color-scheme\s*:\s*light\s*;?/);
});

test('light mode has one block per level except subtle, which is the light base', () => {
  for (const level of LEVELS) oneBlock(lightSel(level));
  assert.equal(all.filter((r) => r.selector === lightSel('subtle')).length, 0);
});

test('every light level block sets only custom properties, only coloured glass ones and never the blur or the radius', () => {
  for (const level of LEVELS) {
    const body = oneBlock(lightSel(level));
    const props = [...body.matchAll(/(?:^|;|\{)\s*([a-z-]+)\s*:/g)].map((m) => m[1]);
    assert.ok(props.length > 0, level);
    assert.deepEqual(props.filter((p) => !COLOURED.includes(p)), [], level);
    assert.ok(!('--lg-filter' in vars(body)) && !('--float-radius' in vars(body)), level);
  }
});

test('each light level block sets the coloured glass variables that its dark block sets', () => {
  const bad: string[] = [];
  for (const level of LEVELS) {
    const dark = Object.keys(vars(blockOf(level))).filter((k) => COLOURED.includes(k));
    const light = Object.keys(vars(oneBlock(lightSel(level))));
    for (const k of dark) if (!light.includes(k)) bad.push(`${level}: ${k}`);
  }
  assert.deepEqual(bad, []);
});

test('every variable of :root that holds a colour or gradient is redefined in the light base block', () => {
  const colour = /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|gradient\(/i;
  const light = vars(oneBlock(LIGHT));
  const missing = Object.entries(rootVars).filter(([k, v]) => colour.test(v) && !(k in light)).map(([k]) => k);
  assert.deepEqual(missing, []);
  assert.ok('--ambient-lift' in light, '--ambient-lift is not set in the light block');
  assert.ok(!('--lg-filter' in light) && !('--float-radius' in light));
});

test('light mode lifts the ambient picture instead of darkening it', () => {
  const lift = Number(vars(oneBlock(LIGHT))['--ambient-lift']?.match(/brightness\(\s*([\d.]+)\s*\)/)?.[1]);
  assert.ok(lift >= 1, `brightness ${lift}`);
});

test('light glass opacity falls strictly from off over subtle, medium and strong to liquid', () => {
  const a = ORDER.map((l) => alpha(lightVars(l)['--glass']));
  for (const x of a) assert.ok(Number.isFinite(x));
  for (let i = 1; i < a.length; i++) assert.ok(a[i] < a[i - 1], `${ORDER[i]} ${a[i]} not below ${ORDER[i - 1]} ${a[i - 1]}`);
  assert.ok(a[0] >= 0.9, `off ${a[0]}`);
  assert.ok(a[4] <= 0.5, `liquid ${a[4]}`);
});

test('the light shade is a white veil and the light scrim a white uniform rgba, each defined once in :root and once in the light base', () => {
  const light = vars(oneBlock(LIGHT));
  assert.match(light['--ambient-shade'], /^rgba\(\s*255\s*,\s*255\s*,\s*255\s*,/);
  const sh = alpha(light['--ambient-shade']);
  assert.ok(sh >= 0.45 && sh <= 0.75, `--ambient-shade alpha ${sh}`);
  assert.match(light['--scrim'], /^rgba\(\s*255\s*,\s*255\s*,\s*255\s*,/);
  assert.ok(!light['--scrim'].includes('gradient('));
  const sc = alpha(light['--scrim']);
  assert.ok(sc > 0.1 && sc <= 0.4, `--scrim alpha ${sc}`);
  const rootBlocks = all.filter((r) => r.selector === ':root');
  const bodies = [rootBlocks.map((r) => r.body).join('\n'), oneBlock(LIGHT)];
  for (const name of ['--scrim', '--ambient-shade']) {
    for (const body of bodies) assert.equal([...body.matchAll(new RegExp(`(?<![\\w-])${name}\\s*:`, 'g'))].length, 1, name);
    for (const level of LEVELS) {
      assert.ok(!(name in vars(oneBlock(lightSel(level)))), `${name} in light ${level}`);
      if (level !== 'subtle') assert.ok(!(name in vars(blockOf(level))), `${name} in dark ${level}`);
    }
  }
});

test('refraction is a separate block that only liquid glass in Chromium gets', () => {
  const refract = all.filter((r) => r.selector === `${sel('liquid')}[data-refract]`);
  assert.equal(refract.length, 1);
  assert.match(vars(refract[0].body)['--lg-filter'] ?? '', /url\(#arrhub-refract\)/);
  const others = all.filter((r) => r !== refract[0] && r.body.includes('url(#'));
  assert.deepEqual(others.map((r) => r.selector), []);
});

function sources(dir: string): string[] {
  return readdirSync(new URL(dir, import.meta.url)).filter((f) => /\.(svelte|ts)$/.test(f)).map((f) => `${dir}${f}`);
}

test('components and pages reach the levels only through variables', () => {
  const hits = [...sources('components/'), ...sources('pages/')].filter((f) => readFileSync(new URL(f, import.meta.url), 'utf8').includes('data-glass'));
  assert.deepEqual(hits, []);
});

test('liquid glass rounds the floating shapes more than the other levels', () => {
  const rootRadius = parseInt(css.match(/--float-radius\s*:\s*(\d+)px/)?.[1] ?? '0');
  const liquid = css.slice(css.indexOf('html[data-glass="liquid"] {'));
  assert.ok(parseInt(liquid.match(/--float-radius\s*:\s*(\d+)px/)?.[1] ?? '0') > rootRadius);
});
