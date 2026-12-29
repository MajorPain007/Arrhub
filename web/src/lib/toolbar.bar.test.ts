import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barMode } from './toolbar.ts';

const rank = (w: number) => {
  const m = barMode(w);
  return m.squeeze ? 4 : m.tiny ? 3 : { full: 0, mid: 1, icon: 2 }[m.search];
};

test('a narrower header never gets a richer mode', () => {
  for (let w = 1600; w > 0; w -= 10) assert.ok(rank(w - 10) >= rank(w), `width ${w}`);
});

test('the steps are pinned to the widths measured in the browser', () => {
  assert.deepEqual([632, 631, 532, 531, 426, 425, 362, 361].map(rank), [0, 1, 1, 2, 2, 3, 3, 4]);
});

test('an unknown width gives the poorest mode', () => {
  for (const w of [0, -50, Number.NaN]) assert.deepEqual(barMode(w), { search: 'icon', tiny: true, squeeze: true });
});
