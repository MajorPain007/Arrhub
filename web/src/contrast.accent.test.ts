import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { composite, contrast } from './lib/contrast.ts';
import { read, rules, withoutMedia } from './testkit.ts';

const all = rules(withoutMedia(read('app.css')));
const LEVELS = ['off', 'subtle', 'medium', 'strong', 'liquid'] as const;
const MODES = ['dark', 'light'] as const;
const BACKGROUNDS = ['#ffffff', '#000000'] as const;
const FRAMES = ['--glass-side', '--glass-rail', '--glass-bar'];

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

const hexRgb = (hex: string) => {
  const h = hex.length === 4 ? [...hex.slice(1)].map((x) => x + x).join('') : hex.slice(1);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};

const files = () => ['components/', 'pages/'].flatMap((d) => readdirSync(new URL(d, import.meta.url)).filter((f) => f.endsWith('.svelte')).map((f) => `${d}${f}`));

const percents = () => {
  const found: { file: string; n: number; texts: string[] }[] = [];
  for (const f of ['app.css', ...files()]) {
    for (const r of rules(read(f))) {
      for (const m of r.body.matchAll(/color-mix\(in srgb,\s*var\(--acc\)\s+(\d+(?:\.\d+)?)%,\s*transparent\)/g)) {
        found.push({ file: f, n: Number(m[1]), texts: /(?<![\w-])color:\s*var\(--txt\)/.test(r.body) ? ['--txt'] : ['--txt', '--dim', '--warn'] });
      }
    }
  }
  return found;
};

test('at least three accent tints are found in the sources', () => {
  assert.ok(percents().length >= 3, String(percents().length));
});

test('text stays readable on every accent tint over glass, with and without scrim', () => {
  const bad: string[] = [];
  const seen = new Map<number, Set<string>>();
  for (const p of percents()) seen.set(p.n, new Set([...(seen.get(p.n) ?? []), ...p.texts]));
  for (const mode of MODES) {
    for (const level of LEVELS) {
      const v = effective(mode, level);
      const [r, g, b] = hexRgb(v['--acc']);
      for (const bg of BACKGROUNDS) {
        const back = composite(v['--ambient-shade'], bg);
        const glasses = Object.keys(v).filter((k) => k.startsWith('--glass'));
        for (const [n, texts] of seen) {
          const tint = `rgba(${r}, ${g}, ${b}, ${n / 100})`;
          const surfaces = [
            ...glasses.map((gl) => ({ label: `${gl}+scrim`, c: composite(tint, composite(v['--scrim'], composite(v[gl], back))) })),
            ...(texts.has('--dim') ? [] : FRAMES).map((fr) => ({ label: fr, c: composite(tint, composite(v[fr], back)) })),
          ];
          for (const s of surfaces) {
            for (const name of texts) {
              const ratio = contrast(v[name], s.c);
              if (ratio < 4.5) bad.push(`${mode}/${level}/${bg}: ${name} on ${n}% accent over ${s.label} is ${ratio.toFixed(2)}`);
            }
          }
        }
      }
    }
  }
  assert.deepEqual(bad, []);
});
