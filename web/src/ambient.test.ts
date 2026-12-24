import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { bodyAfter } from './testkit.ts';

const srcDir = new URL('.', import.meta.url).pathname;
const css = readFileSync(join(srcDir, 'app.css'), 'utf8');
const ambientPath = join(srcDir, 'components', 'Ambient.svelte');

function styleFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return styleFiles(p);
    return name.endsWith('.svelte') || name.endsWith('.css') ? [p] : [];
  });
}

function blocks(text: string, header: RegExp): string[] {
  const out: string[] = [];
  const re = new RegExp(header.source, 'g');
  for (let m = re.exec(text); m; m = re.exec(text)) out.push(bodyAfter(text, text.indexOf('{', m.index)));
  return out;
}

const root = blocks(css, /:root\s*\{/).join('\n');
const reduced = blocks(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/).join('\n');

function rootVar(name: string): string | undefined {
  return root.match(new RegExp(`(?<![\\w-])${name}\\s*:\\s*([^;]+);`))?.[1].trim();
}

function ms(value: string): number {
  const m = value.trim().match(/^([\d.]+)(ms|s)$/);
  return m ? Number(m[1]) * (m[2] === 's' ? 1000 : 1) : NaN;
}

const filterDecl = /(?<![\w-])filter\s*:[^;}]*/g;

test('Ambient.svelte has exactly one filter declaration and it is a blur', () => {
  const text = readFileSync(ambientPath, 'utf8');
  const found = text.match(filterDecl) ?? [];
  assert.equal(found.length, 1, found.join(' | '));
  assert.match(found[0], /blur\(/);
});

test('backdrop-filter is only ever the one shared variable and it is defined once on :root', () => {
  const uses = styleFiles(srcDir).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/backdrop-filter\s*:\s*([^;}]+)/g)].map((m) => m[1].trim()));
  assert.ok(uses.length > 0);
  for (const u of uses) assert.ok(u === 'var(--lg-filter)' || u === 'none', u);
  const v = rootVar('--lg-filter');
  assert.ok(v, '--lg-filter is missing');
  assert.match(v, /^blur\([\d.]+px\)( saturate\([\d.]+%\))?$/);
  assert.ok(Number(v.match(/blur\(([\d.]+)px/)![1]) <= 16, v);
  assert.ok(rootVar('--lg-edge'));
});

test('only Ambient.svelte uses filter: blur', () => {
  const files = styleFiles(srcDir).filter((f) => /(?<![\w-])filter\s*:[^;}]*blur\(/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(files.map((f) => f.slice(srcDir.length)), ['components/Ambient.svelte']);
});

test('Ambient.svelte has no endless animation and no keyframes', () => {
  const text = readFileSync(ambientPath, 'utf8');
  assert.equal((text.match(/\binfinite\b/g) ?? []).length, 0);
  assert.equal((text.match(/@keyframes/g) ?? []).length, 0);
});

test('--dur-ambient is at least one second on :root and zero under reduced motion', () => {
  const v = rootVar('--dur-ambient');
  assert.ok(v, '--dur-ambient is missing in :root');
  assert.ok(ms(v) >= 1000, `--dur-ambient is ${v}`);
  assert.match(reduced, /(?<![\w-])--dur-ambient\s*:\s*0ms/);
});

test('Ambient.svelte transitions run on --dur-ambient and touch only opacity', () => {
  const text = readFileSync(ambientPath, 'utf8');
  const decls = [...text.matchAll(/(?<![\w-])(transition(?:-[\w-]+)?)\s*:\s*([^;}]+)/g)];
  const transitions = decls.filter((m) => m[1] === 'transition');
  assert.ok(transitions.length > 0, 'no transition declaration');
  assert.ok(transitions.some((m) => /var\(\s*--dur-ambient\s*\)/.test(m[2])), 'no transition uses --dur-ambient');
  for (const m of decls) {
    if (m[1] === 'transition' || m[1] === 'transition-property') {
      const props = m[2].replace(/var\((?:[^()]|\([^()]*\))*\)/g, ' ').split(/\s*,\s*/).map((p) => p.trim().split(/\s+/)[0]).filter(Boolean);
      for (const p of props) {
        if (m[1] === 'transition-property' || !/^-?[\d.]+m?s$/.test(p)) assert.equal(p, 'opacity', m[0].trim());
      }
    }
  }
  assert.doesNotMatch(text, /transition\s*:[^;}]*\b(all|transform|filter|background|width|height)\b/);
});

test('app.css defines --ambient-shade and --glass on :root', () => {
  assert.ok(rootVar('--ambient-shade'), '--ambient-shade is missing');
  assert.ok(rootVar('--glass'), '--glass is missing');
});

test('the fanart stays visible: the shade is at most 0.8 opaque and the picture blur at most 16px', () => {
  const alpha = Number(rootVar('--ambient-shade')!.match(/,\s*([\d.]+)\)$/)![1]);
  assert.ok(alpha <= 0.8, `--ambient-shade alpha is ${alpha}`);
  assert.ok(Number(rootVar('--ambient-blur')!.replace('px', '')) <= 16);
});

test('the bottom bar is a floating glass bar above the safe area', () => {
  assert.match(rootVar('--glass-bar') ?? '', /,\s*0\.[6-9]\d*\)$/);
  const nav = readFileSync(join(srcDir, 'components', 'BottomNav.svelte'), 'utf8');
  assert.match(nav, /bottom:\s*calc\(var\(--float-gap\) \+ var\(--safe-bottom\)\)/);
  assert.match(nav, /height:\s*var\(--bottom-nav\)/);
  assert.match(nav, /class="dock float"/);
  assert.match(nav, /--float-bg:\s*var\(--glass-bar\)/);
});

const shell = readFileSync(join(srcDir, 'Shell.svelte'), 'utf8');

test('the changing background steps only on its pages, at a calm pace, through the shared poll and never under reduced motion', async () => {
  const { rotateEvery } = await import('./lib/ambient.ts');
  assert.ok(rotateEvery >= 30_000 && rotateEvery <= 120_000, `rotateEvery is ${rotateEvery}`);
  const effect = shell.slice(shell.indexOf('$effect(() => {\n    if (!changing'));
  const body = effect.slice(0, effect.indexOf('});'));
  assert.match(body, /if \(!changing \|\| matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\) return;/);
  assert.match(body, /return poll\(.*rotateEvery\)/);
  assert.match(shell, /let changing = \$derived\(rotates\(route, instances\)\)/);
  assert.match(shell, /ambientFor\(route, instances, latest, rand, step, art\.title\)/);
});

test('pages with a changing background put their content on a glass sheet with scrim', () => {
  assert.match(shell, /<div class="enter" class:sheet class:scrim=\{sheet\}>/);
  assert.match(shell, /let sheet = \$derived\(changing && page !== 'queue' && page !== 'history'\)/);
  const style = shell.slice(shell.indexOf('<style'));
  const rule = style.slice(style.indexOf('.sheet {'), style.indexOf('}', style.indexOf('.sheet {')));
  assert.match(rule, /background:\s*var\(--glass\)/);
  assert.doesNotMatch(rule, /backdrop-filter|filter:|transition|animation/);
});
