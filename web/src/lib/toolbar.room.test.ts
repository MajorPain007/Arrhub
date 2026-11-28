import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitCount, roomFor } from './toolbar.ts';

test('the room for actions is what segments and the right side leave, not what the buttons already use', () => {
  assert.equal(roomFor(1000, 24, 150, 300, 8), 1000 - 24 - 158 - 300 - 8);
  assert.equal(roomFor(1000, 24, 0, 300, 8), 1000 - 24 - 300 - 8);
});

test('four icon buttons keep fitting while the bar shrinks until they really do not', () => {
  const widths = [34, 34, 34, 34];
  const counts = [800, 600, 480, 479].map((bar) => fitCount(widths, roomFor(bar, 24, 150, 130, 8), 8, 34));
  assert.deepEqual(counts, [4, 4, 4, 2]);
});

test('the answer does not depend on how many buttons are shown right now', () => {
  const room = roomFor(700, 24, 150, 130, 8);
  assert.equal(fitCount([34, 34, 34, 34], room, 8, 34), 4);
});
