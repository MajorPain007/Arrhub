import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffName } from './files.ts';

const join = (p: { text: string }[]) => p.map((x) => x.text).join('');
const changed = (p: { text: string; changed: boolean }[]) => p.filter((x) => x.changed).map((x) => x.text).join('');

test('concatenated parts equal the input', () => {
  for (const [a, b] of [['Show - S01E12 - Title.mkv', 'Show - S01E12 - New Title.mkv'], ['a/b/c.mkv', 'a/b/d/c.mkv'], ['', 'x'], ['x y', ''], ['  ', ' ']]) {
    const d = diffName(a, b);
    assert.equal(join(d.before), a);
    assert.equal(join(d.after), b);
  }
});

test('equal strings change nothing', () => {
  const d = diffName('A - B.mkv', 'A - B.mkv');
  assert.ok(d.before.every((p) => !p.changed));
  assert.ok(d.after.every((p) => !p.changed));
});

test('an inserted word is only changed in after', () => {
  const d = diffName('Show - S01E12 - Title.mkv', 'Show - S01E12 - New Title.mkv');
  assert.ok(d.before.every((p) => !p.changed));
  assert.match(changed(d.after), /^New ?$|^ ?New ?$/);
  assert.ok(changed(d.after).includes('New'));
  assert.ok(!changed(d.after).includes('Title'));
});

test('a replaced word is marked on both sides', () => {
  const d = diffName('Show - Old.mkv', 'Show - New.mkv');
  assert.equal(changed(d.before), 'Old');
  assert.equal(changed(d.after), 'New');
});

test('paths with slashes work', () => {
  const d = diffName('/tv/Show/Season 1/a.mkv', '/tv/Show/Season 01/a.mkv');
  assert.equal(changed(d.before), '1');
  assert.equal(changed(d.after), '01');
  assert.equal(join(d.after), '/tv/Show/Season 01/a.mkv');
});

test('empty strings give empty lists', () => {
  assert.deepEqual(diffName('', ''), { before: [], after: [] });
  assert.deepEqual(diffName('', 'a').before, []);
  assert.deepEqual(diffName('a', '').after, []);
});

test('neighbouring parts with the same status are merged', () => {
  const d = diffName('a b c', 'a b c');
  assert.deepEqual(d.before, [{ text: 'a b c', changed: false }]);
  const e = diffName('x', 'y z');
  assert.deepEqual(e.after, [{ text: 'y z', changed: true }]);
  for (const side of [d.before, d.after, e.before, e.after]) {
    for (let i = 1; i < side.length; i++) assert.notEqual(side[i].changed, side[i - 1].changed);
  }
});

test('case counts as a difference', () => {
  const d = diffName('Show - title.mkv', 'Show - Title.mkv');
  assert.equal(changed(d.before), 'title');
  assert.equal(changed(d.after), 'Title');
});
