import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const srcDir = new URL('.', import.meta.url).pathname;
const css = readFileSync(join(srcDir, 'app.css'), 'utf8');

function svelteFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return svelteFiles(p);
    return name.endsWith('.svelte') ? [p] : [];
  });
}

const sources: { file: string; css: string }[] = [{ file: 'app.css', css }];
for (const file of svelteFiles(srcDir)) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) sources.push({ file: file.slice(srcDir.length), css: m[1] });
}

function bodyAfter(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

function blocks(text: string, header: RegExp): { head: string; body: string }[] {
  const out: { head: string; body: string }[] = [];
  const re = new RegExp(header.source, 'g');
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const open = text.indexOf('{', m.index);
    out.push({ head: m[0], body: bodyAfter(text, open) });
  }
  return out;
}

function ms(value: string): number {
  const m = value.trim().match(/^([\d.]+)(ms|s)$/);
  return m ? Number(m[1]) * (m[2] === 's' ? 1000 : 1) : NaN;
}

const root = blocks(css, /:root\s*\{/).map((b) => b.body).join('\n');
const reduced = blocks(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/).map((b) => b.body).join('\n');

function rootVar(name: string): string | undefined {
  return root.match(new RegExp(`(?<![\\w-])${name}\\s*:\\s*([^;]+);`))?.[1].trim();
}

const required = ['--dur', '--dur-fast', '--dur-page', '--dur-count', '--dur-shine', '--dur-breathe', '--dur-pulse', '--dur-kenburns', '--dur-confetti', '--dur-skeleton', '--dur-spin', '--ease', '--ease-soft', '--ease-pop'];

test('app.css defines every motion variable on :root', () => {
  for (const name of required) assert.ok(rootVar(name), `${name} is missing`);
});

test('the page transition lasts at most 250 ms', () => {
  assert.ok(ms(rootVar('--dur-page') ?? '') <= 250);
});

test('reduced motion switches off animations and transitions', () => {
  assert.ok(reduced.length > 0, 'no prefers-reduced-motion block');
  assert.match(reduced, /animation:\s*none\s*!important/);
  assert.match(reduced, /transition:\s*none\s*!important/);
});

test('reduced motion sets every duration variable to 0ms', () => {
  const durations = [...root.matchAll(/(--dur[\w-]*)\s*:/g)].map((m) => m[1]);
  assert.ok(durations.length >= 10);
  for (const name of durations) {
    assert.match(reduced, new RegExp(`(?<![\\w-])${name}\\s*:\\s*0ms`), `${name} is not zeroed`);
  }
});

const decl = /(?<![\w-])(animation|animation-duration|transition|transition-duration)\s*:\s*([^;}]+)/g;

test('animation and transition declarations take durations and curves only from variables', () => {
  const bad: string[] = [];
  for (const s of sources) {
    for (const m of s.css.matchAll(decl)) {
      const value = m[2].replace(/var\((?:[^()]|\([^()]*\))*\)/g, ' ');
      if (/cubic-bezier\(|steps\(/.test(value)) bad.push(`${s.file}: ${m[0].trim()}`);
      for (const token of value.split(/[\s,]+/).filter(Boolean)) {
        const literal = /^-?[\d.]+m?s$/.test(token) && !/^0+(\.0+)?m?s$/.test(token);
        const curve = /^(ease|ease-in|ease-out|ease-in-out|step-start|step-end)$/.test(token);
        if (literal || curve) bad.push(`${s.file}: ${m[0].trim()}`);
      }
    }
  }
  assert.deepEqual([...new Set(bad)], []);
});

test('keyframes animate only transform and opacity', () => {
  const bad: string[] = [];
  for (const s of sources) {
    for (const k of blocks(s.css, /@keyframes\s+[\w-]+\s*\{/)) {
      const name = k.head.match(/@keyframes\s+([\w-]+)/)![1];
      const allowed = name === 'unhide' ? ['visibility'] : ['transform', 'opacity'];
      const props = [...k.body.matchAll(/([\w-]+)\s*:\s*[^;{}]+/g)].map((m) => m[1]);
      for (const p of props) if (!allowed.includes(p)) bad.push(`${s.file}: ${name} animates ${p}`);
    }
  }
  assert.deepEqual(bad, []);
});

function infiniteSelectors(): { file: string; selector: string }[] {
  const out: { file: string; selector: string }[] = [];
  for (const s of sources) {
    const text = s.css;
    for (const m of text.matchAll(/\binfinite\b/g)) {
      let depth = 0;
      let open = -1;
      for (let i = m.index! - 1; i >= 0; i--) {
        if (text[i] === '}') depth++;
        else if (text[i] === '{') {
          if (depth === 0) { open = i; break; }
          depth--;
        }
      }
      let start = open;
      while (start > 0 && !'{};'.includes(text[start - 1])) start--;
      out.push({ file: s.file, selector: text.slice(start, open).trim() });
    }
  }
  return out;
}

test('endless animations belong only to spinner, row, shine, breathe and pulse, and aurora in Ambient.svelte', () => {
  const bad = infiniteSelectors()
    .filter((r) => !/\.(spinner|row|shine|breathe|pulse)(?![\w-])/.test(r.selector) && !(/\.aurora(?![\w-])/.test(r.selector) && r.file === 'components/Ambient.svelte'))
    .map((r) => `${r.file}: ${r.selector}`);
  assert.deepEqual(bad, []);
});

test('the aurora exception is narrow: only Ambient.svelte has an endless .aurora rule', () => {
  const files = [...new Set(infiniteSelectors().filter((r) => /\.aurora(?![\w-])/.test(r.selector)).map((r) => r.file))];
  assert.deepEqual(files, ['components/Ambient.svelte']);
  const others = sources.filter((s) => s.file !== 'components/Ambient.svelte' && /\.aurora(?![\w-])/.test(s.css));
  assert.deepEqual(others.map((s) => s.file), []);
});

test('no runtime dependency is added', () => {
  const pkg = JSON.parse(readFileSync(join(srcDir, '..', 'package.json'), 'utf8'));
  assert.deepEqual(pkg.dependencies ?? {}, {});
  assert.deepEqual(Object.keys(pkg.devDependencies).sort(), ['@sveltejs/vite-plugin-svelte', 'svelte', 'svelte-check', 'typescript', 'vite']);
});
