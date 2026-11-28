import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultLayout, moveBy, moveByKey, moveTo, normalize, resolveLayout, canCustomize, same, sections, toggle, visible, type Layout } from './layout.ts';

const std = ['recent', 'coming', 'needs', 'stats', 'apps'];

test('the five sections come in the standard order', () => {
  assert.deepEqual([...sections], std);
});

test('defaultLayout has the standard order, nothing hidden and is a fresh object each time', () => {
  const a = defaultLayout();
  assert.deepEqual(a, { order: std, hidden: [] });
  a.order.reverse();
  a.hidden.push('apps');
  assert.deepEqual(defaultLayout(), { order: std, hidden: [] });
  assert.notEqual(defaultLayout(), defaultLayout());
  assert.notEqual(defaultLayout().order, defaultLayout().order);
});

test('defaultLayout does not share state with sections', () => {
  defaultLayout().order.push('x');
  assert.deepEqual([...sections], std);
});

test('normalize keeps a valid layout as it is', () => {
  const l = { order: ['apps', 'stats', 'needs', 'coming', 'recent'], hidden: ['stats'] };
  assert.deepEqual(normalize(l), l);
});

test('normalize appends a missing section in standard order', () => {
  assert.deepEqual(normalize({ order: ['apps', 'recent'], hidden: [] }), { order: ['apps', 'recent', 'coming', 'needs', 'stats'], hidden: [] });
  assert.deepEqual(normalize({ order: ['stats', 'apps', 'needs', 'recent'], hidden: ['recent'] }), { order: ['stats', 'apps', 'needs', 'recent', 'coming'], hidden: ['recent'] });
});

test('normalize copes with a server answer where a section is missing', () => {
  const l = normalize({ order: ['coming', 'recent', 'needs', 'apps'], hidden: [] });
  assert.equal(l.order.length, 5);
  assert.deepEqual(l.order, ['coming', 'recent', 'needs', 'apps', 'stats']);
  assert.deepEqual(visible(l), l.order);
});

test('normalize drops unknown names and duplicates', () => {
  assert.deepEqual(normalize({ order: ['apps', 'weather', 'apps', 'recent', 'Recent', ''], hidden: ['x', 'stats', 'stats'] }), {
    order: ['apps', 'recent', 'coming', 'needs', 'stats'],
    hidden: ['stats'],
  });
});

test('normalize turns rubbish into the default and never throws', () => {
  for (const raw of [null, undefined, 0, 1, '', 'recent', true, [], ['recent'], {}, { order: 'recent' }, { order: 5, hidden: 'apps' }, { order: null, hidden: null }, () => 1, Symbol('x')]) {
    assert.deepEqual(normalize(raw), defaultLayout(), String(typeof raw));
  }
});

test('normalize ignores non-string entries', () => {
  assert.deepEqual(normalize({ order: [1, null, 'apps', {}, ['recent']], hidden: [2, 'needs', undefined] }), {
    order: ['apps', 'recent', 'coming', 'needs', 'stats'],
    hidden: ['needs'],
  });
});

test('normalize returns a new object and leaves the input alone', () => {
  const raw = { order: ['apps', 'recent'], hidden: ['apps'] };
  const copy = structuredClone(raw);
  const l = normalize(raw);
  assert.deepEqual(raw, copy);
  l.order.push('x');
  l.hidden.push('x');
  assert.deepEqual(raw, copy);
});

test('moveBy moves a section one step and returns a new object', () => {
  const l = defaultLayout();
  const up = moveBy(l, 'needs', -1);
  assert.deepEqual(up.order, ['recent', 'needs', 'coming', 'stats', 'apps']);
  const down = moveBy(l, 'needs', 1);
  assert.deepEqual(down.order, ['recent', 'coming', 'stats', 'needs', 'apps']);
  assert.deepEqual(l, defaultLayout());
  assert.notEqual(up, l);
  assert.notEqual(up.order, l.order);
});

test('moveBy keeps the hidden list', () => {
  const l: Layout = { order: std.slice(), hidden: ['apps', 'recent'] };
  assert.deepEqual(moveBy(l, 'stats', -1).hidden, ['apps', 'recent']);
});

test('moveBy leaves the ends where they are', () => {
  const l = defaultLayout();
  assert.deepEqual(moveBy(l, 'recent', -1), l);
  assert.deepEqual(moveBy(l, 'apps', 1), l);
  assert.notEqual(moveBy(l, 'recent', -1), l);
});

test('moveBy ignores an unknown id', () => {
  const l = defaultLayout();
  assert.deepEqual(moveBy(l, 'weather', 1), l);
  assert.deepEqual(moveBy(l, '', -1), l);
});

test('moveByKey maps the arrow keys to one step', () => {
  const l = defaultLayout();
  assert.deepEqual(moveByKey(l, 'stats', 'ArrowUp'), moveBy(l, 'stats', -1));
  assert.deepEqual(moveByKey(l, 'stats', 'ArrowDown'), moveBy(l, 'stats', 1));
  assert.deepEqual(moveByKey(l, 'stats', 'ArrowUp')?.order, ['recent', 'coming', 'stats', 'needs', 'apps']);
});

test('moveByKey answers null for every other key', () => {
  const l = defaultLayout();
  for (const key of ['ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Tab', 'Escape', 'a', 'arrowup', 'Home', 'End', '']) {
    assert.equal(moveByKey(l, 'stats', key), null, key);
  }
});

test('moveByKey at the end gives an unchanged layout, not null', () => {
  const l = defaultLayout();
  assert.deepEqual(moveByKey(l, 'recent', 'ArrowUp'), l);
  assert.deepEqual(moveByKey(l, 'apps', 'ArrowDown'), l);
});

test('toggle hides and shows a section', () => {
  const l = defaultLayout();
  const hidden = toggle(l, 'needs');
  assert.deepEqual(hidden.hidden, ['needs']);
  assert.deepEqual(hidden.order, std);
  assert.deepEqual(l, defaultLayout());
  assert.deepEqual(toggle(hidden, 'needs'), defaultLayout());
});

test('toggle can hide several sections and show one of them again', () => {
  let l = toggle(toggle(toggle(defaultLayout(), 'apps'), 'recent'), 'stats');
  assert.deepEqual([...l.hidden].sort(), ['apps', 'recent', 'stats']);
  l = toggle(l, 'recent');
  assert.deepEqual([...l.hidden].sort(), ['apps', 'stats']);
});

test('toggle ignores an unknown id', () => {
  assert.deepEqual(toggle(defaultLayout(), 'weather'), defaultLayout());
});

test('visible is the order without the hidden sections', () => {
  assert.deepEqual(visible(defaultLayout()), std);
  assert.deepEqual(visible({ order: ['apps', 'stats', 'recent', 'coming', 'needs'], hidden: ['stats', 'needs'] }), ['apps', 'recent', 'coming']);
  assert.deepEqual(visible({ order: std, hidden: std }), []);
});

test('changing the order and hiding show up in visible', () => {
  let l = moveBy(moveBy(defaultLayout(), 'apps', -1), 'apps', -1);
  l = toggle(l, 'coming');
  assert.deepEqual(visible(l), ['recent', 'apps', 'needs', 'stats']);
});

test('same compares content, order of order counts, order of hidden does not', () => {
  assert.equal(same(defaultLayout(), defaultLayout()), true);
  assert.equal(same({ order: std, hidden: ['apps', 'stats'] }, { order: std, hidden: ['stats', 'apps'] }), true);
  assert.equal(same(defaultLayout(), moveBy(defaultLayout(), 'stats', -1)), false);
  assert.equal(same(defaultLayout(), toggle(defaultLayout(), 'apps')), false);
  assert.equal(same({ order: std, hidden: ['apps'] }, { order: std, hidden: ['apps', 'stats'] }), false);
  assert.equal(same({ order: std, hidden: ['apps'] }, { order: std, hidden: ['stats'] }), false);
});

test('reset is defaultLayout and equals the standard', () => {
  let l = toggle(moveBy(defaultLayout(), 'apps', -1), 'needs');
  assert.equal(same(l, defaultLayout()), false);
  l = defaultLayout();
  assert.equal(same(l, normalize(null)), true);
  assert.deepEqual(visible(l), std);
});

test('moveTo puts a section at the given place and keeps the others in order', () => {
  const l = defaultLayout();
  assert.deepEqual(moveTo(l, 'apps', 0).order, ['apps', 'recent', 'coming', 'needs', 'stats']);
  assert.deepEqual(moveTo(l, 'recent', 4).order, ['coming', 'needs', 'stats', 'apps', 'recent']);
  assert.deepEqual(moveTo(l, 'needs', 99).order, ['recent', 'coming', 'stats', 'apps', 'needs']);
  assert.deepEqual(moveTo(l, 'weather', 1), l);
  assert.deepEqual(l, defaultLayout());
});

test('resolveLayout normalizes what load returns and does not fail', async () => {
  const r = await resolveLayout(async () => ({ order: ['apps', 'stats', 'needs', 'coming', 'recent'], hidden: ['stats'] }));
  assert.deepEqual(r, { layout: { order: ['apps', 'stats', 'needs', 'coming', 'recent'], hidden: ['stats'] }, failed: false });
  assert.deepEqual((await resolveLayout(async () => null)).layout, defaultLayout());
  assert.equal((await resolveLayout(async () => null)).failed, false);
});

test('resolveLayout reports a failed load with the default layout', async () => {
  const r = await resolveLayout(() => Promise.reject(new Error('offline')));
  assert.deepEqual(r, { layout: defaultLayout(), failed: true });
});

test('canCustomize is false only after a failed load', () => {
  assert.equal(canCustomize({ failed: false }), true);
  assert.equal(canCustomize({ failed: true }), false);
});
