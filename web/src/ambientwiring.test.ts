import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { bodyAfter } from './testkit.ts';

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

test('Ambient.svelte tints only the plain base and draws no colour spots, endless animation or keyframes', () => {
  const markup = ambient.slice(ambient.indexOf('</script>'), ambient.indexOf('<style'));
  assert.match(markup, /tint/);
  assert.doesNotMatch(ambient, /radial-gradient|linear-gradient|\binfinite\b|@keyframes|aurora|wash/);
});

test('Ambient.svelte still has exactly one filter and it is a blur, used nowhere else', () => {
  const re = /(?<![\w-])filter\s*:[^;}]*/g;
  const found = ambient.match(re) ?? [];
  assert.equal(found.length, 1);
  assert.match(found[0], /blur\(/);
  const others = [...walk(srcDir, '.svelte'), ...walk(srcDir, '.css')].filter((f) => !f.endsWith('components/Ambient.svelte') && /(?<![\w-])filter\s*:[^;}]*blur\(/.test(readFileSync(f, 'utf8'))).map(rel);
  assert.deepEqual(others, []);
});

test('app.css defines at least three glass variables as rgba on :root', () => {
  const names = [...root.matchAll(/(--glass[\w-]*)\s*:\s*([^;]+);/g)];
  assert.ok(names.length >= 3, names.map((m) => m[1]).join(', '));
  for (const n of ['--glass', '--glass-side', '--glass-rail']) assert.match(rootVar(n) ?? '', /^rgba\(/, n);
});

const flat = /background\s*:\s*var\(--(panel|rail)\)/;
const allowed = new Set(['components/Dialog.svelte', 'components/AuthCard.svelte', 'components/SearchBox.svelte', 'pages/Api.svelte', 'components/Skeleton.svelte', 'components/Conditions.svelte']);

test('opaque surface backgrounds remain only in the allowlist', () => {
  const files = [...walk(join(srcDir, 'components'), '.svelte'), ...walk(join(srcDir, 'pages'), '.svelte'), join(srcDir, 'app.css')];
  const bad = files.map(rel).filter((f) => !allowed.has(f)).filter((f) => flat.test(styleOf(read(f)) + (f.endsWith('.css') ? read(f) : '')));
  assert.deepEqual(bad, []);
});

test('the allowlist has no stale entries', () => {
  for (const f of allowed) assert.ok(existsSync(join(srcDir, f)), f);
});

test('the bars and menus use a glass variable as background', () => {
  for (const f of ['Sidebar']) {
    assert.match(styleOf(read(`components/${f}.svelte`)), /(background|--float-bg)\s*:\s*var\(--glass[\w-]*\)/, f);
  }
  assert.match(read('components/Header.svelte'), /<header class="float"/);
});

test('the list table and its mobile rows use glass', () => {
  const lists = blocks(css, /(?:^|\n)\s*\.list\s*\{/);
  assert.ok(lists.length > 0);
  assert.ok(lists.some((b) => /background\s*:\s*var\(--glass/.test(b.body)), '.list');
  const rows = blocks(css, /(?:^|\n)\s*\.list tbody tr\s*\{/).filter((b) => /border-radius/.test(b.body));
  assert.ok(rows.length > 0);
  assert.ok(rows.every((b) => /background\s*:\s*var\(--glass/.test(b.body)), '.list tbody tr');
});
