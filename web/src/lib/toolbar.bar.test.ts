import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as toolbar from './toolbar.ts';

const barMode = (toolbar as any).barMode as (w: number, seg: number, rest: number) => any;
const barNeed = (toolbar as any).barNeed as (m: any, seg: number, rest: number) => number;

const order = (m: any) => {
  if (m.squeeze) return 6;
  if (m.segments === 'menu') return 5;
  if (m.tiny) return 4;
  return { full: 0, mid: 1, icon: 2 }[m.search as 'full' | 'mid' | 'icon'] + 0;
};

const cases: [number, number][] = [[0, 0], [335, 0], [155, 305], [0, 305], [335, 305], [600, 600]];
const widths = Array.from({ length: 160 }, (_, i) => i * 10);

test('the barMode and barNeed functions exist', () => {
  assert.equal(typeof barMode, 'function');
  assert.equal(typeof barNeed, 'function');
});

test('a very wide bar gets the richest mode', () => {
  for (const [seg, rest] of cases) {
    const m = barMode(100000, seg, rest);
    assert.equal(m.search, 'full');
    assert.equal(m.segments, 'row');
    assert.equal(m.tiny, false);
    assert.equal(m.squeeze, false);
  }
});

test('a narrower bar never gets a richer mode', () => {
  for (const [seg, rest] of cases) {
    let prev = -1;
    for (const w of [...widths].reverse()) {
      const r = order(barMode(w, seg, rest));
      assert.ok(r >= prev, `width ${w} seg ${seg} rest ${rest}`);
      prev = r;
    }
  }
});

test('more segment or tool width never makes the mode richer at the same width', () => {
  for (const w of widths) {
    for (const [seg, rest] of cases) {
      const base = order(barMode(w, seg, rest));
      assert.ok(order(barMode(w, seg + 100, rest)) >= base, `seg ${w}`);
      assert.ok(order(barMode(w, seg, rest + 100)) >= base, `rest ${w}`);
    }
  }
});

test('the chosen mode fits and the next richer one does not', () => {
  for (const [seg, rest] of cases) {
    const poorest = barMode(0, seg, rest);
    const floor = barNeed(poorest, seg, rest);
    for (const w of widths) {
      const m = barMode(w, seg, rest);
      if (w >= floor) {
        assert.ok(barNeed(m, seg, rest) <= w, `mode fits at ${w}`);
        const richer = widths
          .map((x) => barMode(x, seg, rest))
          .filter((c) => order(c) < order(m));
        if (richer.length) {
          const next = richer.reduce((a, b) => (order(a) > order(b) ? a : b));
          assert.ok(barNeed(next, seg, rest) > w, `richer mode must not fit at ${w}`);
        }
      } else {
        assert.deepEqual(m, poorest);
      }
    }
  }
});

test('without segments the menu mode is never chosen', () => {
  for (const rest of [0, 305, 600]) {
    for (const w of widths) assert.notEqual(barMode(w, 0, rest).segments, 'menu');
  }
});

test('pages without tools get the full mode on a wide bar and at least the icon on a narrow one', () => {
  assert.equal(barMode(1280, 0, 0).search, 'full');
  assert.equal(barMode(1280, 0, 0).squeeze, false);
  assert.ok(['full', 'mid', 'icon'].includes(barMode(560, 0, 0).search));
  assert.equal(barMode(560, 0, 0).squeeze, false);
});

test('the activity page shows the full search at 1192', () => {
  assert.equal(barMode(1192, 335, 0).search, 'full');
});

test('the library page never overflows unless even the poorest mode does not fit', () => {
  const m = barMode(508, 155, 305);
  const poorest = barMode(0, 155, 305);
  if (barNeed(poorest, 155, 305) <= 508) assert.ok(barNeed(m, 155, 305) <= 508);
  else assert.deepEqual(m, poorest);
});

test('NaN and negative widths give the poorest mode', () => {
  for (const [seg, rest] of cases) {
    const poorest = barMode(0, seg, rest);
    assert.deepEqual(barMode(Number.NaN, seg, rest), poorest);
    assert.deepEqual(barMode(-50, seg, rest), poorest);
  }
});

test('the poorest mode is squeezed and has icon search', () => {
  const m = barMode(0, 155, 305);
  assert.equal(m.search, 'icon');
  assert.equal(m.tiny, true);
  assert.equal(m.squeeze, true);
  assert.equal(m.segments, 'menu');
  assert.equal(barMode(0, 0, 0).segments, 'row');
});

test('the need of each mode is pinned to the widths measured in the browser', () => {
  const modes = [
    { search: 'full', tiny: false, segments: 'row', squeeze: false },
    { search: 'mid', tiny: false, segments: 'row', squeeze: false },
    { search: 'icon', tiny: false, segments: 'row', squeeze: false },
    { search: 'icon', tiny: true, segments: 'row', squeeze: false },
    { search: 'icon', tiny: true, segments: 'menu', squeeze: false },
    { search: 'icon', tiny: true, segments: 'menu', squeeze: true },
  ];
  assert.deepEqual(modes.map((m) => barNeed(m, 155, 347)), [1150, 1050, 944, 880, 845, 695]);
  assert.deepEqual(modes.map((m) => barNeed(m, 335, 0)), [975, 875, 769, 705, 490, 340]);
  assert.deepEqual(modes.map((m) => barNeed(m, 0, 0)), [632, 532, 426, 362, 362, 212]);
});

test('the chosen mode at measured widths of the library and activity pages', () => {
  assert.equal(barMode(1192, 155, 347).search, 'full');
  assert.equal(barMode(1008, 335, 0).search, 'full');
  assert.equal(barMode(700, 335, 0).segments, 'menu');
  assert.equal(barMode(520, 155, 347).squeeze, true);
});

test('segments go into the menu before the title and the user are squeezed', () => {
  const m = barMode(490, 335, 0);
  assert.equal(m.segments, 'menu');
  assert.equal(m.squeeze, false);
  assert.equal(barMode(489, 335, 0).squeeze, true);
});
