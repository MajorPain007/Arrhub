import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markupOf, read, rules, styleOf } from './testkit.ts';

const bodies = (css: string, selector: string) =>
  rules(css).filter((r) => r.selector.split(',').map((s) => s.trim()).includes(selector)).map((r) => r.body).join('\n');

const shell = read('Shell.svelte');
const shellCss = styleOf(shell);
const appCss = read('app.css');

test('no container inside the shell scrolls the page, the document does', () => {
  for (const sel of ['.shell', '.main', '.content', '.enter']) assert.doesNotMatch(bodies(shellCss, sel), /overflow(-y)?\s*:\s*(auto|scroll|hidden)/, sel);
  assert.doesNotMatch(bodies(shellCss, '.shell'), /(^|[;\s])height\s*:/);
});

test('the bars float over the content in one sticky group whose height is shared as --top', () => {
  const markup = markupOf(shell);
  const group = markup.slice(markup.indexOf('<div class="top"'), markup.indexOf('<main'));
  for (const part of ['<AppStrip', '<Header', '<PageTabs']) assert.ok(group.includes(part), part);
  assert.match(group, /bind:clientHeight=\{top\}/);
  assert.match(bodies(shellCss, '.top'), /position\s*:\s*sticky/);
  assert.match(shell, /setProperty\('--top'/);
});

test('anchors land below the bars and sticky parts stick below them', () => {
  assert.match(bodies(appCss, 'html'), /scroll-padding-top\s*:[^;]*var\(--top\)/);
  assert.match(appCss, /scroll-padding-bottom\s*:[^;]*var\(--bottom-nav\)/);
  assert.match(styleOf(read('components/Toolbar.svelte')), /position:\s*sticky;\s*top:\s*var\(--top\)/);
  assert.match(bodies(styleOf(read('pages/Library.svelte')), '.jumpcol'), /top\s*:\s*calc\(var\(--top\)/);
});

test('sidebar and fanart stay put while the page scrolls', () => {
  const side = bodies(styleOf(read('components/Sidebar.svelte')), '.side');
  assert.match(side, /position\s*:\s*sticky/);
  assert.match(side, /height\s*:\s*calc\(100dvh/);
  assert.match(bodies(styleOf(read('components/Ambient.svelte')), '.ambient'), /position\s*:\s*fixed/);
});

test('an open dialog holds the page still and the hidden refraction filter takes no line', () => {
  assert.match(bodies(appCss, 'html:has(dialog:modal)'), /overflow\s*:\s*hidden/);
  assert.match(bodies(appCss, 'body > svg'), /position\s*:\s*absolute/);
});
