import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contrast } from './contrast.ts';
import { averageRgb, spineOf } from './spine.ts';

const px = (...p: number[][]) => Uint8ClampedArray.from(p.flat());

test('averageRgb averages the pixels of an opaque image', () => {
  assert.deepEqual(averageRgb(px([10, 20, 30, 255], [30, 40, 50, 255])), [20, 30, 40]);
});

test('averageRgb of a single pixel is that pixel', () => {
  assert.deepEqual(averageRgb(px([200, 100, 50, 255])), [200, 100, 50]);
});

test('averageRgb ignores pixels with alpha below 128', () => {
  assert.deepEqual(averageRgb(px([255, 0, 0, 127], [10, 20, 30, 255], [0, 255, 0, 0])), [10, 20, 30]);
});

test('averageRgb counts pixels with alpha of exactly 128', () => {
  assert.deepEqual(averageRgb(px([100, 100, 100, 128], [200, 200, 200, 255])), [150, 150, 150]);
});

test('averageRgb falls back to the dark default for empty or fully transparent data', () => {
  assert.deepEqual(averageRgb(new Uint8ClampedArray(0)), [40, 48, 60]);
  assert.deepEqual(averageRgb(px([255, 255, 255, 0], [9, 9, 9, 127])), [40, 48, 60]);
});

test('averageRgb returns whole channels within 0 to 255', () => {
  const [r, g, b] = averageRgb(px([255, 0, 1, 255], [254, 0, 0, 255], [255, 255, 255, 255]));
  for (const v of [r, g, b]) {
    assert.ok(Number.isInteger(v), String(v));
    assert.ok(v >= 0 && v <= 255, String(v));
  }
});

test('spineOf returns a hex background and a black or white foreground', () => {
  const s = spineOf([40, 48, 60]);
  assert.match(s.bg, /^#[0-9a-f]{6}$/);
  assert.ok(s.fg === '#ffffff' || s.fg === '#000000', s.fg);
});

test('spineOf keeps the background close to the given colour', () => {
  const s = spineOf([200, 40, 40]);
  const ch = [1, 3, 5].map((i) => parseInt(s.bg.slice(i, i + 2), 16));
  assert.ok(ch[0] > ch[1] && ch[0] > ch[2], s.bg);
});

test('spineOf gives white on black and black on white', () => {
  assert.equal(spineOf([0, 0, 0]).fg, '#ffffff');
  assert.equal(spineOf([255, 255, 255]).fg, '#000000');
});

test('spineOf reaches a contrast of 4.5 for every colour of a grid, grey mid tones included', () => {
  const steps = [0, 51, 102, 118, 128, 153, 204, 255];
  const colours: [number, number, number][] = [[118, 118, 118], [128, 128, 128], [0, 0, 0], [255, 255, 255]];
  for (const r of steps) for (const g of steps) for (const b of steps) colours.push([r, g, b]);
  for (const c of colours) {
    const s = spineOf(c);
    assert.match(s.bg, /^#[0-9a-f]{6}$/, c.join());
    assert.ok(contrast(s.fg, s.bg) >= 4.5, `${c.join()}: ${s.fg} on ${s.bg} = ${contrast(s.fg, s.bg)}`);
  }
});
