import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cssMs, tweenAt } from './motion.ts';

test('cssMs reads milliseconds and seconds', () => {
  assert.equal(cssMs('280ms'), 280);
  assert.equal(cssMs('1.2s'), 1200);
  assert.equal(cssMs('.6s'), 600);
  assert.equal(cssMs('.22s'), 220);
  assert.equal(cssMs(' 24000ms '), 24000);
});

test('cssMs gives 0 for zero, empty and nonsense input', () => {
  assert.equal(cssMs('0s'), 0);
  assert.equal(cssMs('0ms'), 0);
  assert.equal(cssMs(''), 0);
  assert.equal(cssMs('abc'), 0);
});

test('tweenAt starts exactly at from and ends exactly at to', () => {
  assert.equal(tweenAt(10, 50, 0, 400), 10);
  assert.equal(tweenAt(10, 50, 400, 400), 50);
  assert.equal(tweenAt(10, 50, 900, 400), 50);
});

test('tweenAt clamps negative elapsed to from', () => {
  assert.equal(tweenAt(10, 50, -30, 400), 10);
});

test('tweenAt jumps to the target when the duration is zero or negative', () => {
  assert.equal(tweenAt(10, 50, 0, 0), 50);
  assert.equal(tweenAt(10, 50, 100, 0), 50);
  assert.equal(tweenAt(10, 50, 100, -5), 50);
});

test('tweenAt rises strictly and monotonically between from and to', () => {
  let last = 0;
  for (let t = 1; t < 400; t += 1) {
    const v = tweenAt(0, 100, t, 400);
    assert.ok(v > 0 && v < 100, `t=${t} v=${v}`);
    assert.ok(v >= last, `t=${t} v=${v} last=${last}`);
    last = v;
  }
});

test('tweenAt falls strictly and monotonically when the target is lower', () => {
  let last = 100;
  for (let t = 1; t < 400; t += 1) {
    const v = tweenAt(100, 0, t, 400);
    assert.ok(v > 0 && v < 100, `t=${t} v=${v}`);
    assert.ok(v <= last, `t=${t} v=${v} last=${last}`);
    last = v;
  }
});

test('tweenAt eases out: more than half the distance is covered in the first half', () => {
  assert.ok(tweenAt(0, 100, 200, 400) > 50);
  assert.ok(tweenAt(100, 0, 200, 400) < 50);
  assert.ok(tweenAt(20, 60, 100, 400) > 20 + 0.25 * 40);
});
