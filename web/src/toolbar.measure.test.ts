import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markupOf, read, styleOf, rules } from './testkit.ts';

const toolbar = read('components/Toolbar.svelte');
const segment = read('components/Segment.svelte');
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

test('the segment switch has a collapsed prop with a popup button', () => {
  const s = script(segment);
  assert.match(s, /\bcollapsed\b/);
  const m = markupOf(segment);
  assert.match(m, /\bcollapsed\b/);
  assert.match(m, /aria-haspopup/);
  assert.match(m, /aria-expanded/);
});

test('the segment links stay in the markup when collapsed so the row stays measurable', () => {
  const m = markupOf(segment);
  assert.doesNotMatch(m, /\{#if\s+!?collapsed\s*\}[\s\S]*<a\b[\s\S]*\{\/if\}[\s\S]*<a\b/);
  const links = m.slice(m.indexOf('{#each'), m.indexOf('{/each}'));
  assert.match(links, /<a\b/);
  const before = m.slice(0, m.indexOf('{#each'));
  assert.doesNotMatch(before.slice(before.lastIndexOf('{#if segments')), /\{#if\s+!collapsed/);
  const css = styleOf(segment);
  const hidden = rules(css).filter((r) => /visibility\s*:\s*hidden/.test(r.body));
  assert.ok(hidden.length > 0, 'a rule hides the row with visibility: hidden');
  assert.ok(hidden.some((r) => /position\s*:\s*absolute/.test(r.body)), 'the hidden row is taken out of the flow');
});

test('the header has no fixed pixel thresholds any more', () => {
  const s = script(header);
  for (const n of ['1100', '1272', '640', '592']) assert.doesNotMatch(s, new RegExp(`\\b${n}\\b`), n);
  const derived = s.split('\n').filter((l) => l.includes('$derived')).join('\n');
  assert.doesNotMatch(derived, /<=?\s*\d{3,4}/);
});

test('the header takes its layout from barMode and the dock', () => {
  const s = script(header);
  assert.match(s, /barMode\(/);
  assert.match(s, /from '\.\.\/lib\/toolbar\.ts'/);
  assert.match(s, /\bdock\./);
});

test('the dock holds the reported segment and tool widths and the header width', () => {
  assert.match(dock, /\bseg\s*=/);
  assert.match(dock, /\brest\s*=/);
  assert.match(dock, /\b(width|bar|header)\w*\s*=/i);
});
