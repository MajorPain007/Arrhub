import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as dialog from './dialog.ts';

test('a busy dialog stays open whether or not it has changes', () => {
  assert.equal(dialog.closeDecision(true, false), 'stay');
  assert.equal(dialog.closeDecision(true, true), 'stay');
});

test('an idle dialog with changes asks before closing', () => {
  assert.equal(dialog.closeDecision(false, true), 'ask');
});

test('an idle dialog without changes closes', () => {
  assert.equal(dialog.closeDecision(false, false), 'close');
});

const rect = { left: 100, top: 50, right: 300, bottom: 250 };

test('points inside the rectangle are not outside', () => {
  assert.equal(dialog.isOutside(rect, 200, 150), false);
});

test('points on the edges are not outside', () => {
  assert.equal(dialog.isOutside(rect, 100, 150), false);
  assert.equal(dialog.isOutside(rect, 300, 150), false);
  assert.equal(dialog.isOutside(rect, 200, 50), false);
  assert.equal(dialog.isOutside(rect, 200, 250), false);
  assert.equal(dialog.isOutside(rect, 100, 50), false);
  assert.equal(dialog.isOutside(rect, 300, 250), false);
});

test('a point just past any one side is outside', () => {
  assert.equal(dialog.isOutside(rect, 99, 150), true);
  assert.equal(dialog.isOutside(rect, 301, 150), true);
  assert.equal(dialog.isOutside(rect, 200, 49), true);
  assert.equal(dialog.isOutside(rect, 200, 251), true);
});

test('a point just inside each side is not outside', () => {
  assert.equal(dialog.isOutside(rect, 101, 150), false);
  assert.equal(dialog.isOutside(rect, 299, 150), false);
  assert.equal(dialog.isOutside(rect, 200, 51), false);
  assert.equal(dialog.isOutside(rect, 200, 249), false);
});

test('a far corner point is outside', () => {
  assert.equal(dialog.isOutside(rect, 0, 0), true);
  assert.equal(dialog.isOutside(rect, 1000, 1000), true);
});

for (const name of ['CustomFormats', 'ProviderArea', 'QualityProfiles', 'RecordArea']) {
  test(`${name} edit dialog asks before closing and stays open while a request runs`, () => {
    const src = readFileSync(new URL(`../components/${name}.svelte`, import.meta.url), 'utf8');
    const tag = src.match(/<Dialog [^\n]*\{busy\}[^\n]*>/g) ?? [];
    assert.ok(tag.some((t) => t.includes('onrequestclose={cancel}')), 'the edit dialog hands closing to cancel with the busy flag');
    assert.ok(src.includes('closeDecision(busy,'), 'cancel decides with closeDecision');
  });
}

test('the dialog element refuses close requests while busy so the browser cannot close it and reopen it', () => {
  const src = readFileSync(new URL('../components/Dialog.svelte', import.meta.url), 'utf8');
  assert.ok(src.includes("closedby={busy ? 'none' : 'closerequest'}"));
});
