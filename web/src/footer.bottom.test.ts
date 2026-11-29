import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyAfter, read, rules, styleOf } from './testkit.ts';

const bodies = (css: string, selector: string) => rules(css).filter((r) => r.selector.split(',').map((s) => s.trim()).includes(selector)).map((r) => r.body).join('\n');

const shell = styleOf(read('Shell.svelte'));
const appCss = read('app.css');
const library = styleOf(read('pages/Library.svelte'));

const fills = /flex\s*:\s*1\b|flex-grow\s*:\s*[1-9]|min-height\s*:\s*100%|height\s*:\s*100%|min-height\s*:\s*100(d|s|l)?vh|grid-template-rows\s*:\s*minmax\(0,\s*1fr\)|grid-template-rows\s*:\s*1fr/;

test('the content area is a column that hands its full height to the page inside', () => {
  const content = bodies(shell, '.content');
  assert.match(content, /display\s*:\s*(flex|grid)/);
  if (/display\s*:\s*flex/.test(content)) assert.match(content, /flex-direction\s*:\s*column/);
  const enter = bodies(shell, '.enter') + '\n' + bodies(appCss, '.enter') + '\n' + bodies(shell, '.content > .enter');
  assert.match(enter, fills, 'the page wrapper must fill the content area');
});

test('the library frame fills the available height instead of shrinking to its content', () => {
  const frame = bodies(library, '.frame');
  assert.doesNotMatch(frame, /align-items\s*:\s*(flex-start|start)/);
  assert.match(frame, fills);
});

test('the library footer is pushed to the bottom of the page when there are few titles', () => {
  const foot = bodies(library, '.foot');
  assert.match(foot, /margin-top\s*:\s*auto|margin\s*:\s*auto\b|margin-block-start\s*:\s*auto/);
});

test('the library footer stays sticky at the bottom and glassy', () => {
  const foot = bodies(library, '.foot');
  assert.match(foot, /position\s*:\s*sticky/);
  assert.match(foot, /bottom\s*:/);
  assert.match(read('pages/Library.svelte'), /<footer class="foot float"/);
});
