import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitCount } from './toolbar.ts';

const total = (w: number[], gap: number) => w.reduce((a, b) => a + b, 0) + gap * Math.max(0, w.length - 1);

test('an empty list fits zero entries', () => {
  assert.equal(fitCount([], 500, 8, 40), 0);
  assert.equal(fitCount([], 0, 8, 40), 0);
});

test('everything fits when the sum is exactly the available width', () => {
  const w = [50, 60, 70];
  assert.equal(fitCount(w, total(w, 10), 10, 40), 3);
  assert.equal(fitCount(w, total(w, 10) + 100, 10, 40), 3);
});

test('one pixel too narrow drops entries and the rest plus the more button fits', () => {
  const w = [50, 60, 70];
  const available = total(w, 10) - 1;
  const k = fitCount(w, available, 10, 40);
  assert.ok(k < 3);
  assert.ok(total(w.slice(0, k), 10) + 10 + 40 <= available || k === 0);
  if (k < 3) assert.ok(total(w.slice(0, k + 1), 10) + 10 + 40 > available);
});

test('the largest count that leaves room for the more button wins', () => {
  assert.equal(fitCount([50, 50, 50, 50], 209, 10, 30), 2);
  assert.equal(fitCount([50, 50, 50, 50], 210, 10, 30), 3);
  assert.equal(fitCount([50, 50, 50, 50], 149, 10, 30), 1);
  assert.equal(fitCount([50, 50, 50, 50], 150, 10, 30), 2);
});

test('uneven widths are taken from the front in order', () => {
  assert.equal(fitCount([200, 10, 10], 150, 5, 20), 0);
  assert.equal(fitCount([10, 10, 200], 100, 5, 20), 2);
});

test('no space or negative space fits nothing', () => {
  assert.equal(fitCount([10, 20], 0, 5, 20), 0);
  assert.equal(fitCount([10, 20], -50, 5, 20), 0);
  assert.equal(fitCount([10, 20], 5, 5, 20), 0);
});

test('more space never shows fewer entries', () => {
  for (let n = 0; n <= 8; n++) {
    const widths = Array.from({ length: n }, (_, i) => 30 + ((i * 17) % 40));
    for (const gap of [0, 6, 12]) {
      let last = 0;
      for (let available = -10; available <= 700; available++) {
        const k = fitCount(widths, available, gap, 36);
        assert.ok(k >= 0 && k <= n, `n=${n} available=${available}`);
        assert.ok(k >= last, `n=${n} gap=${gap} available=${available}`);
        last = k;
      }
      assert.equal(last, n);
    }
  }
});
