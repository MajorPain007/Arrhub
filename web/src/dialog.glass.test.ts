import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read, rules, styleOf, withoutMedia } from './testkit.ts';

const style = withoutMedia(styleOf(read('components/Dialog.svelte')));
const body = (selector: string) => rules(style).find((r) => r.selector === selector)?.body ?? '';
const root = read('app.css').slice(read('app.css').indexOf(':root'));
const defined = (name: string) => new RegExp(`(?<![\\w-])${name}\\s*:`).test(root.slice(0, root.indexOf('\n}')));

test('the dialog frame is glass from the shared variables, like the sidebar, and not an opaque panel', () => {
  const frame = body('dialog');
  const glass = frame.match(/background:\s*var\((--glass[\w-]*)\)/);
  assert.ok(glass, frame);
  assert.ok(defined(glass[1]), `${glass[1]} is not defined on :root, so the contrast test cannot cover it`);
  assert.match(frame, /backdrop-filter:\s*var\(--lg-filter\)/);
  assert.match(frame, /box-shadow:[^;]*var\(--lg-edge\)/);
  assert.match(frame, /background-image:\s*var\(--lg-shine\)/);
  assert.doesNotMatch(frame, /var\(--panel2?\)/);
});

test('the sticky action bar of a dialog is glass too, and the backdrop only dims', () => {
  const bar = body('.body :global(.actions)');
  assert.match(bar, /background:\s*var\(--glass[\w-]*\)/);
  assert.doesNotMatch(bar, /var\(--panel2?\)/);
  assert.match(body('dialog::backdrop'), /background:\s*var\(--shade-strong\)/);
});

test('the dialog stays a native dialog with its A-114 and A-189 behaviour', () => {
  const src = read('components/Dialog.svelte');
  assert.match(src, /closedby=\{busy \? 'none' : 'closerequest'\}/);
  assert.match(src, /showModal\(\)/);
  assert.match(src, /onpointerdown=\{press\}/);
});

test('cards in the profile editor are lighter than the dialog glass so they do not look doubled', () => {
  const card = rules(styleOf(read('components/QualityProfiles.svelte'))).find((r) => r.selector === '.card')?.body ?? '';
  assert.doesNotMatch(card, /background:\s*var\(--glass\)/);
  assert.match(card, /background:\s*color-mix\(/);
});
