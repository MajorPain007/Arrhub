import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConditions, conditionsOf, filtersKey, fromStored, migrateFilters, parseFilters, removeFilter, saveFilter, sameConditions, toStored, type Conditions, type CustomFilter, type StoredConditions } from './filters.ts';
import { filterItems, noFilter, type LibItem, type Named, type Tag } from './library.ts';

const none: Conditions = { monitored: 'all', missing: false, status: '', profile: 0, tag: 0, extra: '' };
const some: Conditions = { monitored: 'yes', missing: true, status: 'ended', profile: 2, tag: 3, extra: '' };
const storedNone: StoredConditions = { monitored: 'all', missing: false, status: '', profile: '', tag: '', extra: '' };
const storedSome: StoredConditions = { monitored: 'yes', missing: true, status: 'ended', profile: 'HD-1080p', tag: 'kids', extra: '' };
const entry = (id: string, name: string, conditions: StoredConditions = storedNone): CustomFilter => ({ id, name, conditions });
const profilesA: Named[] = [{ id: 2, name: 'Any' }, { id: 4, name: 'HD-1080p' }];
const tagsA: Tag[] = [{ id: 3, label: 'kids' }, { id: 5, label: 'anime' }];
const profilesB: Named[] = [{ id: 4, name: 'Ultra-HD' }, { id: 9, name: 'HD-1080p' }];
const tagsB: Tag[] = [{ id: 3, label: 'other' }, { id: 8, label: 'kids' }];
const item = (id: number, profileId: number, tagIds: number[] = []): LibItem => ({ id, title: `T${id}`, year: 2000, status: 'ended', monitored: true, added: '2020-01-01', size: 0, profileId, tagIds, missing: false, info: '', episodes: 0, files: 0 });

test('storage keys are per library type', () => {
  assert.equal(filtersKey('sonarr'), 'arrhub.filters.sonarr');
  assert.equal(filtersKey('radarr'), 'arrhub.filters.radarr');
});

test('conditions are taken from a filter without the search text', () => {
  assert.deepEqual(conditionsOf({ query: 'abc', monitored: 'yes', missing: true, status: 'ended', profile: 2, tag: 3, extra: '' }), some);
  assert.deepEqual(conditionsOf(noFilter), none);
});

test('applying conditions keeps the current search text', () => {
  assert.deepEqual(applyConditions({ ...noFilter, query: 'abc' }, some), { query: 'abc', ...some });
  assert.deepEqual(applyConditions({ query: 'x', ...some }, none), { query: 'x', ...none });
});

test('same conditions compare every field', () => {
  assert.equal(sameConditions(some, { ...some }), true);
  assert.equal(sameConditions(some, none), false);
  for (const change of [{ monitored: 'no' }, { missing: false }, { status: 'continuing' }, { profile: 1 }, { tag: 1 }]) {
    assert.equal(sameConditions(some, { ...some, ...change } as Conditions), false);
  }
});

test('parsing nothing, broken JSON or a non-array gives an empty list', () => {
  assert.deepEqual(parseFilters(null), []);
  assert.deepEqual(parseFilters(''), []);
  assert.deepEqual(parseFilters('{not json'), []);
  assert.deepEqual(parseFilters('{"id":"a"}'), []);
  assert.deepEqual(parseFilters('"x"'), []);
  assert.deepEqual(parseFilters('42'), []);
});

test('parsing keeps valid entries in order', () => {
  const list = [entry('a', 'One', storedSome), entry('b', 'Two')];
  assert.deepEqual(parseFilters(JSON.stringify(list)), list);
});

test('parsing accepts names and whole numbers for profile and tag', () => {
  const list = [entry('a', 'Names', storedSome), entry('b', 'Old ids', { ...storedNone, profile: 2, tag: 3 }), entry('c', 'Zero', { ...storedNone, profile: 0, tag: 0 })];
  assert.deepEqual(parseFilters(JSON.stringify(list)), list);
});

test('parsing drops invalid entries and keeps the valid ones', () => {
  const good = entry('a', 'Good', storedSome);
  const raw = [
    good,
    null,
    'x',
    5,
    { id: '', name: 'No id', conditions: storedNone },
    { id: 'b', name: '', conditions: storedNone },
    { id: 'c', name: 'No conditions' },
    { id: 'd', name: 'Partial', conditions: { monitored: 'all', missing: false } },
    { id: 'e', name: 'Bad monitored', conditions: { ...storedNone, monitored: 'maybe' } },
    { id: 'f', name: 'Bad missing', conditions: { ...storedNone, missing: 'yes' } },
    { id: 'g', name: 'Decimal profile', conditions: { ...storedNone, profile: 1.5 } },
    { id: 'h', name: 'Null tag', conditions: { ...storedNone, tag: null } },
    { id: 'h2', name: 'Object tag', conditions: { ...storedNone, tag: {} } },
    { id: 'h3', name: 'Null profile', conditions: { ...storedNone, profile: null } },
    { id: 'h4', name: 'Decimal tag', conditions: { ...storedNone, tag: 0.5 } },
    { id: 'i', name: 'Bad status', conditions: { ...storedNone, status: 1 } },
    { id: 7, name: 'Number id', conditions: storedNone },
    entry('j', 'Last'),
  ];
  assert.deepEqual(parseFilters(JSON.stringify(raw)), [good, entry('j', 'Last')]);
});

test('saving without an id appends a new entry with an id', () => {
  const list = [entry('a', 'One')];
  const next = saveFilter(list, '  Two  ', storedSome);
  assert.equal(next.length, 2);
  assert.deepEqual(next[0], list[0]);
  assert.equal(next[1].name, 'Two');
  assert.deepEqual(next[1].conditions, storedSome);
  assert.equal(typeof next[1].id, 'string');
  assert.notEqual(next[1].id, '');
  assert.notEqual(next[1].id, 'a');
});

test('saving does not change the given list', () => {
  const list = [entry('a', 'One')];
  const copy = JSON.parse(JSON.stringify(list));
  const next = saveFilter(list, 'Two', storedSome);
  assert.notEqual(next, list);
  assert.deepEqual(list, copy);
  saveFilter(list, 'One', storedSome, 'a');
  assert.deepEqual(list, copy);
});

test('saving many times gives different ids', () => {
  let list: CustomFilter[] = [];
  for (let n = 0; n < 20; n++) list = saveFilter(list, `F${n}`, storedNone);
  assert.equal(new Set(list.map((f) => f.id)).size, 20);
});

test('saving with an id replaces that entry in place and keeps the id', () => {
  const list = [entry('a', 'One'), entry('b', 'Two'), entry('c', 'Three')];
  const next = saveFilter(list, ' Zwei ', storedSome, 'b');
  assert.deepEqual(next, [entry('a', 'One'), entry('b', 'Zwei', storedSome), entry('c', 'Three')]);
});

test('an entry may keep its own name, also in other case', () => {
  const list = [entry('a', 'One'), entry('b', 'Two')];
  assert.deepEqual(saveFilter(list, 'Two', storedSome, 'b')[1], entry('b', 'Two', storedSome));
  assert.equal(saveFilter(list, 'TWO', storedSome, 'b')[1].name, 'TWO');
});

test('a name used by another entry is refused without regard to case', () => {
  const list = [entry('a', 'One'), entry('b', 'Two')];
  assert.throws(() => saveFilter(list, 'one', storedNone), new Error('A filter with this name already exists'));
  assert.throws(() => saveFilter(list, ' ONE ', storedNone), new Error('A filter with this name already exists'));
  assert.throws(() => saveFilter(list, 'One', storedNone, 'b'), new Error('A filter with this name already exists'));
});

test('an empty or blank name is refused', () => {
  assert.throws(() => saveFilter([], '', storedNone), new Error('Give the filter a name'));
  assert.throws(() => saveFilter([entry('a', 'One')], '   ', storedNone, 'a'), new Error('Give the filter a name'));
});

test('removing drops the entry and leaves the given list alone', () => {
  const list = [entry('a', 'One'), entry('b', 'Two'), entry('c', 'Three')];
  const next = removeFilter(list, 'b');
  assert.deepEqual(next, [entry('a', 'One'), entry('c', 'Three')]);
  assert.equal(list.length, 3);
});

test('removing an unknown id changes nothing', () => {
  const list = [entry('a', 'One')];
  const next = removeFilter(list, 'zzz');
  assert.deepEqual(next, list);
  assert.notEqual(next, list);
});

test('toStored turns ids into names', () => {
  assert.deepEqual(toStored({ ...some, profile: 4, tag: 3 }, profilesA, tagsA), { ...storedSome });
});

test('toStored gives an empty name for 0 and for unknown ids', () => {
  assert.deepEqual(toStored(none, profilesA, tagsA), storedNone);
  assert.deepEqual(toStored({ ...none, profile: 99, tag: 99 }, profilesA, tagsA), storedNone);
  assert.deepEqual(toStored({ ...none, profile: 4 }, [], []), storedNone);
});

test('fromStored turns names into ids of this instance', () => {
  assert.deepEqual(fromStored(storedSome, profilesA, tagsA), { ...some, profile: 4, tag: 3 });
  assert.deepEqual(fromStored(storedSome, profilesB, tagsB), { ...some, profile: 9, tag: 8 });
});

test('fromStored maps an empty name to 0 and an unknown name to -1', () => {
  assert.deepEqual(fromStored(storedNone, profilesA, tagsA), none);
  assert.deepEqual(fromStored({ ...storedNone, profile: 'Missing', tag: 'nope' }, profilesA, tagsA), { ...none, profile: -1, tag: -1 });
  assert.equal(fromStored({ ...storedNone, profile: 'hd-1080p' }, profilesA, tagsA).profile, -1);
  assert.equal(fromStored({ ...storedNone, tag: 'Kids' }, profilesA, tagsA).tag, -1);
});

test('fromStored keeps 0 and rejects other old numbers', () => {
  assert.deepEqual(fromStored({ ...storedNone, profile: 0, tag: 0 }, profilesA, tagsA), none);
  assert.deepEqual(fromStored({ ...storedNone, profile: 4, tag: 3 }, profilesA, tagsA), { ...none, profile: -1, tag: -1 });
});

test('names survive a round trip on the same instance', () => {
  const c: Conditions = { ...some, profile: 9, tag: 8 };
  assert.deepEqual(fromStored(toStored(c, profilesB, tagsB), profilesB, tagsB), c);
  assert.deepEqual(fromStored(toStored(none, profilesB, tagsB), profilesB, tagsB), none);
});

test('migrating converts known ids and zero, keeps unknown numbers and names', () => {
  const list = [
    entry('a', 'Known', { ...storedNone, profile: 4, tag: 3 }),
    entry('b', 'Zero', { ...storedNone, profile: 0, tag: 0 }),
    entry('c', 'Unknown', { ...storedNone, profile: 77, tag: 78 }),
    entry('d', 'Named', storedSome),
    entry('e', 'Mixed', { ...storedNone, profile: 4, tag: 'kids' }),
  ];
  assert.deepEqual(migrateFilters(list, profilesA, tagsA), [
    entry('a', 'Known', { ...storedNone, profile: 'HD-1080p', tag: 'kids' }),
    entry('b', 'Zero'),
    entry('c', 'Unknown', { ...storedNone, profile: 77, tag: 78 }),
    entry('d', 'Named', storedSome),
    entry('e', 'Mixed', { ...storedNone, profile: 'HD-1080p', tag: 'kids' }),
  ]);
});

test('migrating with nothing to do returns the same content and does not change the input', () => {
  const list = [entry('a', 'One', storedSome), entry('b', 'Two')];
  const copy = JSON.parse(JSON.stringify(list));
  assert.deepEqual(migrateFilters(list, profilesA, tagsA), copy);
  assert.deepEqual(migrateFilters([], profilesA, tagsA), []);
  const old = [entry('a', 'Old', { ...storedNone, profile: 4 })];
  const oldCopy = JSON.parse(JSON.stringify(old));
  migrateFilters(old, profilesA, tagsA);
  assert.deepEqual(old, oldCopy);
});

test('migrating twice changes nothing more', () => {
  const once = migrateFilters([entry('a', 'Old', { ...storedNone, profile: 4, tag: 3 })], profilesA, tagsA);
  assert.deepEqual(migrateFilters(once, profilesA, tagsA), once);
});

test('two instances: a profile name only matches the profile with that name', () => {
  const stored = toStored({ ...none, profile: 4 }, profilesA, tagsA);
  assert.equal(stored.profile, 'HD-1080p');
  const items = [item(1, 4), item(2, 9), item(3, 2)];
  const onA = filterItems(items, { ...noFilter, ...fromStored(stored, profilesA, tagsA) });
  assert.deepEqual(onA.map((i) => i.id), [1]);
  const onB = filterItems(items, { ...noFilter, ...fromStored(stored, profilesB, tagsB) });
  assert.deepEqual(onB.map((i) => i.id), [2]);
});

test('two instances: a missing profile name shows no titles', () => {
  const stored: StoredConditions = { ...storedNone, profile: 'HD-1080p' };
  const profilesC: Named[] = [{ id: 4, name: 'Other' }];
  const items = [item(1, 4), item(2, 9), item(3, 0)];
  const c = fromStored(stored, profilesC, []);
  assert.equal(c.profile, -1);
  assert.deepEqual(filterItems(items, { ...noFilter, ...c }), []);
});

test('two instances: a missing tag name shows no titles', () => {
  const items = [item(1, 4, [3]), item(2, 4, [8]), item(3, 4, [])];
  const stored: StoredConditions = { ...storedNone, tag: 'kids' };
  assert.deepEqual(filterItems(items, { ...noFilter, ...fromStored(stored, profilesA, tagsA) }).map((i) => i.id), [1]);
  assert.deepEqual(filterItems(items, { ...noFilter, ...fromStored(stored, profilesB, tagsB) }).map((i) => i.id), [2]);
  assert.deepEqual(filterItems(items, { ...noFilter, ...fromStored({ ...storedNone, tag: 'gone' }, profilesB, tagsB) }), []);
});

test('an unmigrated old id never shows titles of another instance', () => {
  const items = [item(1, 4, [3]), item(2, 9, [8])];
  const c = fromStored({ ...storedNone, profile: 4 }, profilesB, tagsB);
  assert.deepEqual(filterItems(items, { ...noFilter, ...c }), []);
});

test('toStored keeps the stored name when the instance does not know it', () => {
  const kept = { ...storedNone, profile: 'Anime', tag: 'other' };
  const unknown = { ...none, profile: -1, tag: -1 };
  assert.deepEqual(toStored(unknown, profilesA, tagsA, kept), { ...storedNone, profile: 'Anime', tag: 'other' });
  assert.deepEqual(toStored(unknown, profilesA, tagsA), storedNone);
  assert.equal(toStored({ ...none, profile: 4, tag: -1 }, profilesA, tagsA, kept).profile, 'HD-1080p');
});
