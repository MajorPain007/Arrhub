import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from './testkit.ts';

const toolbar = read('components/Toolbar.svelte');
const header = read('components/Header.svelte');
const dock = read('lib/dock.svelte.ts');

const script = (s: string) => s.slice(0, s.indexOf('</script>'));

test('the toolbar never measures synchronously inside the ResizeObserver callback', () => {
  const s = script(toolbar);
  assert.doesNotMatch(s, /new ResizeObserver\(\s*measure\s*\)/);
  assert.match(s, /new ResizeObserver\(/);
  assert.match(s, /requestAnimationFrame\(/);
  assert.match(s, /cancelAnimationFrame\(/);
  const at = s.indexOf('new ResizeObserver(');
  const after = s.slice(at, at + 300);
  assert.match(after, /requestAnimationFrame/);
});

test('the toolbar cancels a pending frame on cleanup', () => {
  const s = script(toolbar);
  const cleanup = s.slice(s.indexOf('return () =>', s.indexOf('new ResizeObserver(')));
  assert.match(cleanup, /cancelAnimationFrame/);
  assert.match(cleanup, /disconnect\(\)/);
});

test('the header has no fixed pixel thresholds any more', () => {
  const s = script(header);
  for (const n of ['1100', '1272', '640', '592']) assert.doesNotMatch(s, new RegExp(`\\b${n}\\b`), n);
  const derived = s.split('\n').filter((l) => l.includes('$derived')).join('\n');
  assert.doesNotMatch(derived, /<=?\s*\d{3,4}/);
});

test('the header takes its layout from barMode', () => {
  const s = script(header);
  assert.match(s, /barMode\(/);
  assert.match(s, /from '\.\.\/lib\/toolbar\.ts'/);
});
