import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdNavigation, leaveTarget, navigationHeld } from './leave.ts';

const click = (href: string | null, over: Partial<{ button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean }> = {}) => ({
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
  target: { closest: (selector: string) => (href === null || selector !== 'a[href^="#/"]' || !href.startsWith('#/') ? null : { getAttribute: () => href }) },
  ...over,
});

test('a plain click on an app link with unsaved changes is held back and names the target', () => {
  assert.equal(leaveTarget(click('#/app/sonarr/library'), true, '#/app/sonarr/settings/general'), '#/app/sonarr/library');
});

test('nothing is held back without unsaved changes', () => {
  assert.equal(leaveTarget(click('#/app/sonarr/library'), false, '#/x'), null);
});

test('clicks that are not a plain left click on an app link are left alone', () => {
  assert.equal(leaveTarget(click(null), true, '#/x'), null);
  assert.equal(leaveTarget(click('#/a', { button: 1 }), true, '#/x'), null);
  for (const key of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey'] as const) assert.equal(leaveTarget(click('#/a', { [key]: true }), true, '#/x'), null, key);
  assert.equal(leaveTarget(click('#/a', { defaultPrevented: true }), true, '#/x'), null);
});

test('a link to the page that is already open is not held back', () => {
  assert.equal(leaveTarget(click('#/same'), true, '#/same'), null);
});

test('a link that leaves the app is not held back', () => {
  assert.equal(leaveTarget(click('https://www.thetvdb.com'), true, '#/x'), null);
});

test('the page that is open decides whether a navigation is held back, an old page no longer does', () => {
  assert.equal(navigationHeld(), false);
  const first = holdNavigation(() => true);
  assert.equal(navigationHeld(), true);
  const second = holdNavigation(() => false);
  first();
  assert.equal(navigationHeld(), false);
  holdNavigation(() => true);
  second();
  assert.equal(navigationHeld(), true);
});
