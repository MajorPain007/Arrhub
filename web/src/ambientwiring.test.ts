import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const srcDir = new URL('.', import.meta.url).pathname;
const read = (rel: string) => readFileSync(join(srcDir, rel), 'utf8');
const css = read('app.css');
const ambient = read('components/Ambient.svelte');
const shell = read('Shell.svelte');

function walk(dir: string, ext: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p, ext) : name.endsWith(ext) ? [p] : [];
  });
}
const rel = (p: string) => p.slice(srcDir.length);

function bodyAfter(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

function blocks(text: string, header: RegExp): { head: string; body: string }[] {
  const re = new RegExp(header.source, 'g');
  return [...text.matchAll(re)].map((m) => ({ head: m[0], body: bodyAfter(text, text.indexOf('{', m.index)) }));
}

const root = blocks(css, /:root\s*\{/).map((b) => b.body).join('\n');
const reduced = blocks(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/).map((b) => b.body).join('\n');
const rootVar = (name: string) => root.match(new RegExp(`(?<![\\w-])${name}\\s*:\\s*([^;]+);`))?.[1].trim();

function ms(value: string): number {
  const m = value.trim().match(/^([\d.]+)(ms|s)$/);
  return m ? Number(m[1]) * (m[2] === 's' ? 1000 : 1) : NaN;
}

const styleOf = (text: string) => [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');

test('only Shell.svelte imports Ambient.svelte', () => {
  const users = walk(srcDir, '.svelte').filter((f) => /Ambient\.svelte/.test(readFileSync(f, 'utf8')) && !f.endsWith('components/Ambient.svelte')).map(rel);
  assert.deepEqual(users, ['Shell.svelte']);
});

test('the ambient store is gone and no page uses it', () => {
  assert.equal(existsSync(join(srcDir, 'lib', 'ambient.svelte.ts')), false);
  const users = [...walk(join(srcDir, 'pages'), '.svelte'), ...walk(join(srcDir, 'components'), '.svelte')].filter((f) => /lib\/ambient\.svelte/.test(readFileSync(f, 'utf8'))).map(rel);
  assert.deepEqual(users, []);
  assert.doesNotMatch(shell, /lib\/ambient\.svelte/);
});

test('Shell.svelte always renders Ambient, picks the picture with ambientFor and passes a tint', () => {
  assert.match(shell, /<Ambient\b/);
  assert.doesNotMatch(shell, /ambient\.on/);
  assert.match(shell, /ambientFor\(/);
  assert.match(shell, /<Ambient\b[^>]*\btint=/);
  const tag = shell.match(/<Ambient\b[^>]*>/)?.[0] ?? '';
  assert.doesNotMatch(tag, /\{#if/);
  const at = shell.indexOf('<Ambient');
  assert.doesNotMatch(shell.slice(Math.max(0, at - 80), at), /\{#if[^}]*\}\s*$/);
});

test('Ambient.svelte knows a tint prop in its script', () => {
  const script = ambient.slice(0, ambient.indexOf('</script>'));
  assert.match(script, /\$props\(\)/);
  assert.match(script, /\btint\b/);
});

test('the colour washes use the tint', () => {
  const markup = ambient.slice(ambient.indexOf('</script>'), ambient.indexOf('<style'));
  assert.match(markup, /tint/);
  assert.match(markup, /class="[^"]*\bwash\b/);
});

test('Ambient.svelte has one aurora keyframes block that moves only transform and opacity', () => {
  const ks = blocks(ambient, /@keyframes\s+[\w-]+\s*\{/);
  assert.equal(ks.length, 1);
  assert.match(ks[0].head, /@keyframes\s+aurora\b/);
  const props = [...ks[0].body.matchAll(/([\w-]+)\s*:\s*[^;{}]+/g)].map((m) => m[1]);
  assert.ok(props.length > 0);
  for (const p of props) assert.ok(p === 'transform' || p === 'opacity', p);
});

test('the one endless animation of Ambient.svelte is on .aurora and runs on --dur-aurora', () => {
  assert.equal((ambient.match(/\binfinite\b/g) ?? []).length, 1);
  const rule = ambient.match(/([^{};]+)\{([^{}]*\binfinite\b[^{}]*)\}/);
  assert.ok(rule, 'no rule with infinite');
  assert.match(rule[1], /\.aurora\b/);
  assert.match(rule[2], /animation\s*:[^;]*var\(\s*--dur-aurora\s*\)[^;]*\binfinite\b/);
});

test('--dur-aurora is at least 60 seconds on :root and zero under reduced motion', () => {
  const v = rootVar('--dur-aurora');
  assert.ok(v, '--dur-aurora is missing in :root');
  assert.ok(ms(v) >= 60000, `--dur-aurora is ${v}`);
  assert.match(reduced, /(?<![\w-])--dur-aurora\s*:\s*0ms/);
});

test('Ambient.svelte pauses the aurora while the tab is hidden', () => {
  assert.match(ambient, /visibilitychange/);
  assert.match(ambient, /animation-play-state/);
});

test('Ambient.svelte still has exactly one filter and it is a blur, used nowhere else', () => {
  const re = /(?<![\w-])filter\s*:[^;}]*/g;
  const found = ambient.match(re) ?? [];
  assert.equal(found.length, 1);
  assert.match(found[0], /blur\(/);
  const others = [...walk(srcDir, '.svelte'), ...walk(srcDir, '.css')].filter((f) => !f.endsWith('components/Ambient.svelte') && /(?<![\w-])filter\s*:[^;}]*blur\(/.test(readFileSync(f, 'utf8'))).map(rel);
  assert.deepEqual(others, []);
  const bf = [...walk(srcDir, '.svelte'), ...walk(srcDir, '.css')].filter((f) => /backdrop-filter/.test(readFileSync(f, 'utf8'))).map(rel);
  assert.deepEqual(bf, []);
});

test('app.css defines at least three glass variables as rgba on :root', () => {
  const names = [...root.matchAll(/(--glass[\w-]*)\s*:\s*([^;]+);/g)];
  assert.ok(names.length >= 3, names.map((m) => m[1]).join(', '));
  for (const n of ['--glass', '--glass-side', '--glass-rail']) assert.match(rootVar(n) ?? '', /^rgba\(/, n);
});

const flat = /background\s*:\s*var\(--(panel|side|rail)\)/;
const allowed = new Set(['components/Dialog.svelte', 'components/AuthCard.svelte', 'components/SearchBox.svelte', 'pages/Api.svelte', 'components/Skeleton.svelte']);

test('opaque surface backgrounds remain only in the allowlist', () => {
  const files = [...walk(join(srcDir, 'components'), '.svelte'), ...walk(join(srcDir, 'pages'), '.svelte'), join(srcDir, 'app.css')];
  const bad = files.map(rel).filter((f) => !allowed.has(f)).filter((f) => flat.test(styleOf(read(f)) + (f.endsWith('.css') ? read(f) : '')));
  assert.deepEqual(bad, []);
});

test('the allowlist has no stale entries', () => {
  for (const f of allowed) assert.ok(existsSync(join(srcDir, f)), f);
});

test('the bars and menus use a glass variable as background', () => {
  for (const f of ['Header', 'NavMenu', 'BottomNav', 'AppRail', 'AppStrip']) {
    assert.match(styleOf(read(`components/${f}.svelte`)), /background\s*:\s*var\(--glass[\w-]*\)/, f);
  }
});

test('the list table and its mobile rows use glass', () => {
  const lists = blocks(css, /(?:^|\n)\s*\.list\s*\{/);
  assert.ok(lists.length > 0);
  assert.ok(lists.some((b) => /background\s*:\s*var\(--glass/.test(b.body)), '.list');
  const rows = blocks(css, /(?:^|\n)\s*\.list tbody tr\s*\{/).filter((b) => /border-radius/.test(b.body));
  assert.ok(rows.length > 0);
  assert.ok(rows.every((b) => /background\s*:\s*var\(--glass/.test(b.body)), '.list tbody tr');
});
