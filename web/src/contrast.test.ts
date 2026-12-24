import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { composite, contrast } from './lib/contrast.ts';
import { rules, withoutMedia } from './testkit.ts';

const srcDir = new URL('.', import.meta.url).pathname;
const css = readFileSync(join(srcDir, 'app.css'), 'utf8');

const LEVELS = ['off', 'subtle', 'medium', 'strong', 'liquid'] as const;
const MODES = ['dark', 'light'] as const;
const BACKGROUNDS = ['#ffffff', '#000000'] as const;
const all = rules(withoutMedia(css));

function vars(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(?<![\w-])(--[\w-]+)\s*:\s*([^;]+);?/g)) out[m[1]] = m[2].trim();
  return out;
}

function one(selector: string): Record<string, string> {
  const found = all.filter((r) => r.selector === selector);
  assert.equal(found.length, 1, `exactly one block ${selector}`);
  return vars(found[0].body);
}

function effective(mode: (typeof MODES)[number], level: (typeof LEVELS)[number]): Record<string, string> {
  const dark = { ...one(':root'), ...(level === 'subtle' ? {} : one(`html[data-glass="${level}"]`)) };
  if (mode === 'dark') return dark;
  return { ...dark, ...one('html[data-theme="light"]'), ...(level === 'subtle' ? {} : one(`html[data-theme="light"][data-glass="${level}"]`)) };
}

const cases = () => MODES.flatMap((mode) => LEVELS.flatMap((level) => BACKGROUNDS.map((bg) => ({ mode, level, bg, v: effective(mode, level), label: `${mode}/${level}/${bg}` }))));

test('contrast of black on white is 21', () => {
  assert.ok(Math.abs(contrast('#000000', '#ffffff') - 21) < 0.01);
  assert.ok(Math.abs(contrast('#000', '#fff') - 21) < 0.01);
  assert.ok(Math.abs(contrast('rgb(0, 0, 0)', 'rgb(255,255,255)') - 21) < 0.01);
});

test('contrast of one colour with itself is 1', () => {
  for (const c of ['#4493f8', '#000', '#ffffff', 'rgb(10, 20, 30)']) assert.ok(Math.abs(contrast(c, c) - 1) < 1e-9, c);
});

test('contrast is symmetric', () => {
  assert.equal(contrast('#4493f8', '#121212'), contrast('#121212', '#4493f8'));
  assert.equal(contrast('#777', '#fff'), contrast('#fff', '#777'));
});

test('contrast matches a known WCAG value', () => {
  assert.ok(Math.abs(contrast('#777777', '#ffffff') - 4.48) < 0.02);
  assert.ok(Math.abs(contrast('#767676', '#ffffff') - 4.54) < 0.02);
});

test('contrast reads shorthand and long hex alike', () => {
  assert.equal(contrast('#f80', '#000'), contrast('#ff8800', '#000000'));
});

test('composite mixes with alpha', () => {
  assert.match(composite('rgba(0, 0, 0, 0.5)', '#ffffff'), /^#(80|7f)(80|7f)(80|7f)$/);
  assert.equal(composite('rgba(255, 0, 0, 1)', '#000000'), '#ff0000');
  assert.equal(composite('rgba(255, 0, 0, 0)', '#0000ff'), '#0000ff');
  assert.equal(composite('#102030', '#ffffff'), '#102030');
});

test('composite always answers #rrggbb', () => {
  for (const [fg, bg] of [['rgba(1,2,3,0.37)', '#abc'], ['rgb(9, 9, 9)', '#000'], ['#fff', 'rgba(0,0,0,1)']]) {
    assert.match(composite(fg, bg), /^#[0-9a-f]{6}$/, `${fg} over ${bg}`);
  }
});

test('composite of the two halves matches a hand calculation', () => {
  assert.equal(composite('rgba(200, 100, 0, 0.25)', '#000000'), '#321900');
});

test('app.css defines the colours the check needs in both modes', () => {
  for (const mode of MODES) {
    const v = effective(mode, 'subtle');
    for (const name of ['--txt', '--dim', '--acc', '--ok', '--warn', '--err', '--on-acc', '--ambient-shade', '--glass', '--glass-side', '--glass-rail', '--glass-bar', '--scrim']) assert.ok(v[name], `${mode}: ${name} is missing`);
  }
});

const COLOURS = ['--txt', '--dim', '--acc', '--ok', '--warn', '--err'];
const FRAMES = ['--glass-side', '--glass-rail', '--glass-bar'];
const glassNames = (v: Record<string, string>) => Object.keys(v).filter((k) => k.startsWith('--glass'));
const backdrop = (c: { v: Record<string, string>; bg: string }) => composite(c.v['--ambient-shade'], c.bg);

test('at least three glass surfaces are defined in every mode and level', () => {
  for (const c of cases()) assert.ok(glassNames(c.v).length >= 3, c.label);
});

test('text and dimmed text stay readable on a bare scrim over the lightest and darkest background', () => {
  const bad: string[] = [];
  for (const c of cases()) {
    const surface = composite(c.v['--scrim'], backdrop(c));
    for (const name of ['--txt', '--dim']) {
      const r = contrast(c.v[name], surface);
      if (r < 4.5) bad.push(`${c.label}: ${name} on bare scrim ${surface} is ${r.toFixed(2)}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('every colour stays readable on every glass surface with scrim over the lightest and darkest background', () => {
  const bad: string[] = [];
  for (const c of cases()) {
    for (const glass of glassNames(c.v)) {
      const surface = composite(c.v['--scrim'], composite(c.v[glass], backdrop(c)));
      for (const name of COLOURS) {
        const r = contrast(c.v[name], surface);
        if (r < 4.5) bad.push(`${c.label}: ${name} on ${glass}+scrim ${surface} is ${r.toFixed(2)}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('text and accent stay readable on the frame surfaces without scrim over the lightest and darkest background', () => {
  const bad: string[] = [];
  for (const c of cases()) {
    for (const glass of FRAMES) {
      const surface = composite(c.v[glass], backdrop(c));
      for (const name of ['--txt', '--dim', '--acc']) {
        const r = contrast(c.v[name], surface);
        if (r < 4.5) bad.push(`${c.label}: ${name} on ${glass} ${surface} is ${r.toFixed(2)}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('the jump bar letters are as readable as the accent on glass', () => {
  const lib = readFileSync(join(srcDir, 'pages', 'Library.svelte'), 'utf8');
  const style = lib.slice(lib.indexOf('<style'));
  const open = style.search(/\.jumpcol\s*\{/);
  assert.ok(open >= 0, 'no .jumpcol rule');
  const body = style.slice(style.indexOf('{', open) + 1, style.indexOf('}', open));
  assert.match(body, /background\s*:\s*var\(--glass\)/);
  const bad: string[] = [];
  for (const c of cases()) {
    const surface = composite(c.v['--scrim'], composite(c.v['--glass'], backdrop(c)));
    const r = contrast(c.v['--acc'], surface);
    if (r < 4.5) bad.push(`${c.label}: --acc on the jump bar is ${r.toFixed(2)}`);
  }
  assert.deepEqual(bad, []);
});

test('text on an accent surface stays readable in both modes', () => {
  for (const mode of MODES) {
    const v = effective(mode, 'subtle');
    const r = contrast(v['--on-acc'], v['--acc']);
    assert.ok(r >= 4.5, `${mode}: --on-acc on --acc is ${r.toFixed(2)}`);
  }
  for (const f of ['components/Sidebar.svelte', 'components/QueueCount.svelte']) {
    assert.ok(!/#fff\b/i.test(readFileSync(join(srcDir, f), 'utf8')), `${f} sets white on the accent`);
  }
});

test('text and status colours stay readable on the opaque surfaces in both modes', () => {
  const bad: string[] = [];
  for (const mode of MODES) {
    const v = effective(mode, 'subtle');
    for (const surface of ['--bg', '--panel', '--panel2', '--hover']) {
      for (const name of COLOURS) {
        const c = contrast(v[name], v[surface]);
        if (c < 4.5) bad.push(`${mode}: ${name} on ${surface} is ${c.toFixed(2)}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('the app colours stay readable as text on every glass frame in both modes over the lightest and darkest background', () => {
  const bad: string[] = [];
  for (const mode of MODES) {
    for (const level of LEVELS) {
      const v = effective(mode, level);
      for (const bg of BACKGROUNDS) {
        const peak = composite(v['--ambient-shade'], bg);
        for (const frame of FRAMES) {
          const surface = composite(v[frame], peak);
          for (const name of ['--app-sonarr', '--app-radarr', '--app-prowlarr', '--app-sabnzbd', '--app-seerr']) {
            const c = contrast(v[name], surface);
            if (c < 4.5) bad.push(`${mode}/${level}/${bg}: ${name} on ${frame} is ${c.toFixed(2)}`);
          }
        }
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('the glass sheet with scrim of the pages with changing backgrounds keeps every colour readable over white and black pictures in light and dark', () => {
  const shell = readFileSync(join(srcDir, 'Shell.svelte'), 'utf8');
  assert.match(shell, /\.sheet \{[^}]*background:\s*var\(--glass\)/);
  assert.match(shell, /class:scrim=\{sheet\}/);
  const bad: string[] = [];
  for (const c of cases()) {
    const surface = composite(c.v['--scrim'], composite(c.v['--glass'], backdrop(c)));
    for (const name of [...COLOURS, '--app-sonarr', '--app-radarr', '--app-prowlarr', '--app-sabnzbd']) {
      const r = contrast(c.v[name], surface);
      if (r < 4.5) bad.push(`${c.label}: ${name} on the sheet ${surface} is ${r.toFixed(2)}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('the border of an input stands out 3 to 1 from the field in the light mode, on every glass level', () => {
  for (const c of cases().filter((x) => x.label.startsWith('light'))) {
    assert.ok(contrast(c.v['--field-line'], c.v['--bg']) >= 3, c.label);
    for (const g of glassNames(c.v).filter((n) => /^--glass\d*$/.test(n))) assert.ok(contrast(c.v['--field-line'], composite(c.v[g], backdrop(c))) >= 3 || c.bg !== '#ffffff', `${c.label} ${g}`);
  }
  assert.match(css, /\.input \{[^}]*border: 1px solid var\(--field-line\)/);
});
