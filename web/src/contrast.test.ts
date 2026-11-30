import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { composite, contrast } from './lib/contrast.ts';

const srcDir = new URL('.', import.meta.url).pathname;
const css = readFileSync(join(srcDir, 'app.css'), 'utf8');

function rootBlock(text: string): string {
  const open = text.indexOf('{', text.search(/:root\s*\{/));
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

const root = rootBlock(css);

function rootVar(name: string): string {
  const v = root.match(new RegExp(`(?<![\\w-])${name}\\s*:\\s*([^;]+);`))?.[1].trim();
  assert.ok(v, `${name} is missing in :root`);
  return v;
}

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

test('app.css defines the colours the check needs', () => {
  for (const name of ['--txt', '--dim', '--acc', '--ok', '--warn', '--err', '--ambient-shade', '--glass', '--scrim']) rootVar(name);
});

const COLOURS = ['--txt', '--dim', '--acc', '--ok', '--warn', '--err'];
const peak = () => composite(rootVar('--ambient-shade'), '#ffffff');
const bare = () => composite(rootVar('--scrim'), peak());
const card = () => composite(rootVar('--scrim'), composite(rootVar('--glass'), peak()));

test('text and dimmed text stay readable on a scrim directly over the brightest background', () => {
  for (const name of ['--txt', '--dim']) {
    const c = contrast(rootVar(name), bare());
    assert.ok(c >= 4.5, `${name} on ${bare()} is ${c.toFixed(2)}`);
  }
});

test('text and dimmed text stay readable on a card with scrim over the brightest background', () => {
  for (const name of ['--txt', '--dim']) {
    const c = contrast(rootVar(name), card());
    assert.ok(c >= 4.5, `${name} on ${card()} is ${c.toFixed(2)}`);
  }
});

test('status and accent colours stay readable on a card with scrim over the brightest background', () => {
  for (const name of ['--acc', '--ok', '--warn', '--err']) {
    const c = contrast(rootVar(name), card());
    assert.ok(c >= 4.5, `${name} on ${card()} is ${c.toFixed(2)}`);
  }
});

const glassNames = () => [...root.matchAll(/(?<![\w-])(--glass[\w-]*)\s*:/g)].map((m) => m[1]);

test('at least three glass surfaces are defined on :root', () => {
  assert.ok(glassNames().length >= 3, glassNames().join(', '));
});

test('every colour stays readable on every glass surface with scrim over the brightest background', () => {
  const bad: string[] = [];
  for (const glass of glassNames()) {
    const surface = composite(rootVar('--scrim'), composite(rootVar(glass), peak()));
    for (const name of COLOURS) {
      const c = contrast(rootVar(name), surface);
      if (c < 4.5) bad.push(`${name} on ${glass}+scrim ${surface} is ${c.toFixed(2)}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('text and accent stay readable on the frame surfaces without scrim over the brightest background', () => {
  const bad: string[] = [];
  for (const glass of ['--glass-side', '--glass-rail', '--glass-bar']) {
    const surface = composite(rootVar(glass), peak());
    for (const name of ['--txt', '--dim', '--acc']) {
      const c = contrast(rootVar(name), surface);
      if (c < 4.5) bad.push(`${name} on ${glass} ${surface} is ${c.toFixed(2)}`);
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
  const c = contrast(rootVar('--acc'), card());
  assert.ok(c >= 4.5, `--acc on the jump bar is ${c.toFixed(2)}`);
});

test('text on an accent surface stays readable', () => {
  const c = contrast(rootVar('--on-acc'), rootVar('--acc'));
  assert.ok(c >= 4.5, `--on-acc on --acc is ${c.toFixed(2)}`);
  for (const f of ['components/Sidebar.svelte', 'components/QueueCount.svelte']) {
    assert.ok(!/#fff\b/i.test(readFileSync(join(srcDir, f), 'utf8')), `${f} sets white on the accent`);
  }
});
