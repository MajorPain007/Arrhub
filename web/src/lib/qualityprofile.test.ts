import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGroup, cutoffChoices, groupError, itemId, itemKey, itemName, moveTo, nextGroupId, putInto, renameGroup, setAllowed, setScore, takeOut, ungroup, withValidCutoff, type Profile, type QItem } from './qualityprofile.ts';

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

test('moving puts the entry at the target place and shifts the ones in between', () => {
  assert.deepEqual(moveTo(items(), 1, 3).map(itemId), [0, 1000, 2, 1, 13]);
  assert.deepEqual(moveTo(items(), 4, 0).map(itemId), [13, 0, 1, 1000, 2]);
  assert.deepEqual(moveTo(items(), 3, 2).map(itemId), [0, 1, 2, 1000, 13]);
});

test('a group moves as a whole with its sub qualities', () => {
  const moved = moveTo(items(), 2, 3);
  assert.deepEqual(moved.map(itemId), [0, 1, 2, 1000, 13]);
  assert.deepEqual(moved[3], web480);
});

test('moving outside the list or onto itself leaves the order as it is', () => {
  assert.deepEqual(moveTo(items(), 4, 5), items());
  assert.deepEqual(moveTo(items(), -1, 0), items());
  assert.deepEqual(moveTo(items(), 2, 2), items());
});

test('moving never changes the input and returns a new array', () => {
  const input = items();
  const out = moveTo(input, 1, 3);
  assert.deepEqual(input, items());
  assert.notEqual(out, input);
  assert.notEqual(moveTo(input, 4, 9), input);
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

const names = (its: QItem[]) => its.map((i) => `${itemId(i)}${i.items.length ? '*' : ''}`);

test('the next group id is the highest group id plus one and starts at 1000', () => {
  assert.equal(nextGroupId([single(1, 'SDTV', true)]), 1000);
  assert.equal(nextGroupId(items()), 1001);
  assert.equal(nextGroupId([{ ...web480, id: 1004 }, { ...web480, id: 1002 }]), 1005);
});

test('a group needs a name and at least two qualities', () => {
  assert.equal(groupError(2, 'Mine'), '');
  assert.notEqual(groupError(1, 'Mine'), '');
  assert.notEqual(groupError(0, 'Mine'), '');
  assert.notEqual(groupError(2, ''), '');
  assert.notEqual(groupError(2, '   '), '');
});

test('creating a group replaces the chosen qualities by one group at the position of the lowest one', () => {
  const p = createGroup(profile(), [13, 1], ' Mine ');
  assert.deepEqual(names(p.items), ['0', '1001*', '1000*', '2']);
  const g = p.items[1];
  assert.equal(g.name, 'Mine');
  assert.equal(g.id, 1001);
  assert.deepEqual(g.items.map(itemId), [1, 13]);
  assert.equal(g.allowed, true);
  assert.ok(g.items.every((m) => m.allowed));
});

test('a group with any allowed quality is allowed, one without is not', () => {
  assert.equal(createGroup(profile(), [0, 1], 'G').items[0].allowed, true);
  const none = { ...profile(), items: items().map((i) => ({ ...i, allowed: false })) };
  const g = createGroup(none, [0, 1], 'G').items[0];
  assert.equal(g.allowed, false);
  assert.ok(g.items.every((m) => !m.allowed));
});

test('the cutoff moves to the new group when its quality goes into it, otherwise it stays', () => {
  assert.equal(createGroup(profile(), [1, 2], 'G').cutoff, 1001);
  assert.equal(createGroup(profile(), [2, 13], 'G').cutoff, 1);
  assert.equal(createGroup({ ...profile(), cutoff: 1000 }, [2, 13], 'G').cutoff, 1000);
});

test('creating a group does not change the original', () => {
  const before = profile();
  const copy = JSON.stringify(before);
  const p = createGroup(before, [1, 2], 'G');
  assert.equal(JSON.stringify(before), copy);
  assert.deepEqual(p.items.filter((i) => !i.items.length).map(itemId), [0, 13]);
});

test('renaming changes only the name of that group', () => {
  const p = renameGroup(profile(), 1000, 'Web SD');
  assert.equal(itemName(p.items[2]), 'Web SD');
  assert.equal(itemId(p.items[2]), 1000);
  assert.equal(itemName(p.items[1]), 'SDTV');
});

test('ungrouping puts the members back in place and gives them the allowed state of the group', () => {
  const grouped = profile();
  grouped.items[2] = { ...web480, allowed: false, items: web480.items.map((m) => ({ ...m, allowed: true })) };
  const p = ungroup(grouped, 1000);
  assert.deepEqual(names(p.items), ['0', '1', '12', '8', '2', '13']);
  assert.ok(p.items.slice(2, 4).every((m) => m.allowed === false));
});

test('ungrouping the cutoff group moves the cutoff to the best allowed member', () => {
  assert.equal(ungroup({ ...profile(), cutoff: 1000 }, 1000).cutoff, 8);
  assert.equal(ungroup(profile(), 1000).cutoff, 1);
});

test('ungrouping an unknown group changes nothing', () => {
  assert.deepEqual(ungroup(profile(), 4242), profile());
});

test('taking a quality out puts it right above the group and keeps the group', () => {
  const g = createGroup(profile(), [1, 2, 13], 'G');
  const p = takeOut(g, 1001, 2);
  assert.deepEqual(names(p.items), ['0', '1001*', '2', '1000*']);
  assert.deepEqual(p.items[1].items.map(itemId), [1, 13]);
  assert.equal(p.items[2].allowed, true);
});

test('taking out of a group of two dissolves the group and moves the cutoff', () => {
  const g = createGroup({ ...profile(), cutoff: 2 }, [1, 2], 'G');
  assert.equal(g.cutoff, 1001);
  const p = takeOut(g, 1001, 1);
  assert.deepEqual(names(p.items), ['0', '1', '2', '1000*', '13']);
  assert.equal(p.cutoff, 2);
});

test('allowing a group allows all its members and disallowing clears them', () => {
  const on = setAllowed(setAllowed(items(), 2, false), 2, true);
  assert.ok(on[2].allowed && on[2].items.every((m) => m.allowed));
  const off = setAllowed(items(), 2, false);
  assert.ok(!off[2].allowed && off[2].items.every((m) => !m.allowed));
});

test('a group and a quality with the same number get different keys, also after taking that quality out of the group', () => {
  const low: QItem = { id: 3, name: 'Merged', items: [single(3, 'WEBDL-1080p', true), single(7, 'Bluray-1080p', true), single(5, 'WEBDL-720p', true)], allowed: true };
  const p: Profile = { ...profile(), cutoff: 3, items: [single(1, 'SDTV', false), low] };
  assert.notEqual(itemKey(low), itemKey(single(3, 'WEBDL-1080p', true)));
  const keys = takeOut(p, 3, 3).items.map(itemKey);
  assert.equal(new Set(keys).size, keys.length);
});

test('a quality put into a group leaves the list, joins on its side and takes over whether the group is allowed', () => {
  const low = putInto(profile(), 0, 1000);
  assert.deepEqual(low.items.map(itemId), [1, 1000, 2, 13]);
  assert.deepEqual(low.items[1].items.map(itemId), [0, 12, 8]);
  assert.equal(low.items[1].items[0].allowed, true);
  const high = putInto(profile(), 13, 1000);
  assert.deepEqual(high.items.map(itemId), [0, 1, 1000, 2]);
  assert.deepEqual(high.items[2].items.map(itemId), [12, 8, 13]);
});

test('the cutoff follows its quality into the group', () => {
  assert.equal(putInto(profile(), 1, 1000).cutoff, 1000);
  assert.equal(putInto(profile(), 2, 1000).cutoff, 1);
});

test('only a single quality of the list goes into a group that exists', () => {
  for (const [quality, group] of [[1000, 1000], [12, 1000], [99, 1000], [1, 2], [1, 999]]) assert.deepEqual(putInto(profile(), quality, group), profile());
});
