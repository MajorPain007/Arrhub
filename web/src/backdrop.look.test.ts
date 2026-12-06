import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composite, contrast } from './lib/contrast.ts';
import { read, rules, styleOf, withoutMedia } from './testkit.ts';

const all = rules(withoutMedia(read('app.css')));

function vars(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(?<![\w-])(--[\w-]+)\s*:\s*([^;]+);?/g)) out[m[1]] = m[2].trim();
  return out;
}

const one = (selector: string) => {
  const found = all.filter((r) => r.selector === selector);
  assert.equal(found.length, 1, selector);
  return vars(found[0].body);
};

const effective = (mode: 'dark' | 'light') => (mode === 'dark' ? one(':root') : { ...one(':root'), ...one('html[data-theme="light"]') });

test('the backdrop shade reaches full strength in the upper part', () => {
  const style = styleOf(read('components/Backdrop.svelte'));
  const rule = rules(style).find((r) => r.selector === '.backdrop::after');
  assert.ok(rule, 'no .backdrop::after rule');
  const m = rule.body.match(/linear-gradient\(\s*to bottom\s*,\s*transparent\s*,\s*var\(--shade-strong\)\s+(\d+(?:\.\d+)?)%\s*\)/);
  assert.ok(m, 'the gradient has no stop percentage');
  assert.ok(Number(m[1]) <= 25, `stop at ${m[1]}%`);
});

test('the title text stays readable on the full shade over white and black fanart in both modes', () => {
  const bad: string[] = [];
  for (const mode of ['dark', 'light'] as const) {
    const v = effective(mode);
    for (const fan of ['#000000', '#ffffff']) {
      const c = contrast(v['--txt'], composite(v['--shade-strong'], fan));
      if (c < 4.5) bad.push(`${mode}/${fan}: ${c.toFixed(2)}`);
    }
  }
  assert.deepEqual(bad, []);
});
