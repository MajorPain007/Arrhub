import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutoffChoices, itemId, itemName, moveItem, setAllowed, setScore, withValidCutoff, type Profile, type QItem } from './qualityprofile.ts';

const single = (id: number, name: string, allowed: boolean): QItem => ({
  quality: { id, name },
  items: [],
  allowed,
});

const web480: QItem = {
  id: 1000,
  name: 'WEB 480p',
  items: [single(12, 'WEBRip-480p', true), single(8, 'WEBDL-480p', true)],
  allowed: true,
};

const items = (): QItem[] => [single(0, 'Unknown', false), single(1, 'SDTV', true), web480, single(2, 'DVD', true), single(13, 'Bluray-480p', true)];

const profile = (): Profile => ({
  id: 1,
  name: 'Any',
  upgradeAllowed: false,
  cutoff: 1,
  items: items(),
  minFormatScore: 0,
  cutoffFormatScore: 0,
  minUpgradeFormatScore: 1,
  formatItems: [
    { format: 5, name: 'x265', score: 10 },
    { format: 6, name: 'Remux', score: -5 },
  ],
});

test('a group is identified and named by its own id and name, a single quality by its quality', () => {
  assert.equal(itemId(web480), 1000);
  assert.equal(itemName(web480), 'WEB 480p');
  assert.equal(itemId(single(2, 'DVD', true)), 2);
  assert.equal(itemName(single(2, 'DVD', true)), 'DVD');
});

test('moving up goes one place towards the end of the array, moving down towards the start', () => {
  const up = moveItem(items(), 1, 'up');
  assert.deepEqual(up.map(itemId), [0, 1000, 1, 2, 13]);
  const down = moveItem(items(), 3, 'down');
  assert.deepEqual(down.map(itemId), [0, 1, 2, 1000, 13]);
});

test('a group moves as a whole with its sub qualities', () => {
  const moved = moveItem(items(), 2, 'up');
  assert.deepEqual(moved.map(itemId), [0, 1, 2, 1000, 13]);
  assert.deepEqual(moved[3], web480);
  assert.equal(moved[3]!.items.length, 2);
});

test('moving at the border leaves the list as it is', () => {
  assert.deepEqual(moveItem(items(), 4, 'up'), items());
  assert.deepEqual(moveItem(items(), 0, 'down'), items());
});

test('moving never changes the input and returns a new array', () => {
  const input = items();
  const out = moveItem(input, 1, 'up');
  assert.deepEqual(input, items());
  assert.notEqual(out, input);
  assert.notEqual(moveItem(input, 4, 'up'), input);
});

test('allowing changes only the entry at the index and not the input', () => {
  const input = items();
  const out = setAllowed(input, 0, true);
  assert.equal(out[0]!.allowed, true);
  assert.deepEqual(out.slice(1), items().slice(1));
  assert.deepEqual(input, items());
  const off = setAllowed(input, 2, false);
  assert.equal(off[2]!.allowed, false);
  assert.equal(off[2]!.items.length, 2);
  assert.deepEqual(off.map(itemId), input.map(itemId));
});

test('cutoff choices are the allowed entries in array order, groups included', () => {
  assert.deepEqual(cutoffChoices(items()), [
    { id: 1, name: 'SDTV' },
    { id: 1000, name: 'WEB 480p' },
    { id: 2, name: 'DVD' },
    { id: 13, name: 'Bluray-480p' },
  ]);
  assert.deepEqual(cutoffChoices(setAllowed(items(), 1, false)).map((c) => c.id), [1000, 2, 13]);
});

test('a cutoff that is still allowed stays', () => {
  const p = profile();
  assert.deepEqual(withValidCutoff(p), p);
  assert.deepEqual(withValidCutoff({ ...p, cutoff: 1000 }), { ...p, cutoff: 1000 });
});

test('a cutoff that is no longer allowed becomes the last allowed entry, the best quality', () => {
  const p = { ...profile(), items: setAllowed(items(), 1, false) };
  assert.equal(withValidCutoff(p).cutoff, 13);
  const unknown = { ...profile(), cutoff: 0 };
  assert.equal(withValidCutoff(unknown).cutoff, 13);
  assert.equal(p.cutoff, 1);
});

test('without any allowed entry the profile stays as it is', () => {
  const none = items().map((i) => ({ ...i, allowed: false }));
  const p = { ...profile(), items: none };
  assert.deepEqual(withValidCutoff(p), p);
});

test('a score changes only the format with that id and returns new objects', () => {
  const p = profile();
  const out = setScore(p, 6, 100);
  assert.deepEqual(out.formatItems, [
    { format: 5, name: 'x265', score: 10 },
    { format: 6, name: 'Remux', score: 100 },
  ]);
  assert.deepEqual(p, profile());
  assert.notEqual(out.formatItems, p.formatItems);
  assert.equal(out.formatItems![0], p.formatItems![0]);
  assert.equal(out.name, 'Any');
});

test('a score for an unknown format changes nothing', () => {
  assert.deepEqual(setScore(profile(), 99, 5), profile());
  assert.deepEqual(setScore({ ...profile(), formatItems: undefined }, 5, 1).formatItems, undefined);
});
