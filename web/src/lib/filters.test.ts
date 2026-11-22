import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConditions, conditionsOf, filtersKey, parseFilters, removeFilter, saveFilter, sameConditions, type Conditions, type CustomFilter } from './filters.ts';
import { noFilter } from './library.ts';

const none: Conditions = { monitored: 'all', missing: false, status: '', profile: 0, tag: 0 };
const some: Conditions = { monitored: 'yes', missing: true, status: 'ended', profile: 2, tag: 3 };
const entry = (id: string, name: string, conditions: Conditions = none): CustomFilter => ({ id, name, conditions });

test('storage keys are per library type', () => {
  assert.equal(filtersKey('sonarr'), 'arrhub.filters.sonarr');
  assert.equal(filtersKey('radarr'), 'arrhub.filters.radarr');
});

test('conditions are taken from a filter without the search text', () => {
  assert.deepEqual(conditionsOf({ query: 'abc', monitored: 'yes', missing: true, status: 'ended', profile: 2, tag: 3 }), some);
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
  const list = [entry('a', 'One', some), entry('b', 'Two')];
  assert.deepEqual(parseFilters(JSON.stringify(list)), list);
});

test('parsing drops invalid entries and keeps the valid ones', () => {
  const good = entry('a', 'Good', some);
  const raw = [
    good,
    null,
    'x',
    5,
    { id: '', name: 'No id', conditions: none },
    { id: 'b', name: '', conditions: none },
    { id: 'c', name: 'No conditions' },
    { id: 'd', name: 'Partial', conditions: { monitored: 'all', missing: false } },
    { id: 'e', name: 'Bad monitored', conditions: { ...none, monitored: 'maybe' } },
    { id: 'f', name: 'Bad missing', conditions: { ...none, missing: 'yes' } },
    { id: 'g', name: 'Bad profile', conditions: { ...none, profile: '2' } },
    { id: 'h', name: 'Bad tag', conditions: { ...none, tag: null } },
    { id: 'i', name: 'Bad status', conditions: { ...none, status: 1 } },
    { id: 7, name: 'Number id', conditions: none },
    entry('j', 'Last'),
  ];
  assert.deepEqual(parseFilters(JSON.stringify(raw)), [good, entry('j', 'Last')]);
});

test('saving without an id appends a new entry with an id', () => {
  const list = [entry('a', 'One')];
  const next = saveFilter(list, '  Two  ', some);
  assert.equal(next.length, 2);
  assert.deepEqual(next[0], list[0]);
  assert.equal(next[1].name, 'Two');
  assert.deepEqual(next[1].conditions, some);
  assert.equal(typeof next[1].id, 'string');
  assert.notEqual(next[1].id, '');
  assert.notEqual(next[1].id, 'a');
});

test('saving does not change the given list', () => {
  const list = [entry('a', 'One')];
  const copy = JSON.parse(JSON.stringify(list));
  const next = saveFilter(list, 'Two', some);
  assert.notEqual(next, list);
  assert.deepEqual(list, copy);
  saveFilter(list, 'One', some, 'a');
  assert.deepEqual(list, copy);
});

test('saving many times gives different ids', () => {
  let list: CustomFilter[] = [];
  for (let n = 0; n < 20; n++) list = saveFilter(list, `F${n}`, none);
  assert.equal(new Set(list.map((f) => f.id)).size, 20);
});

test('saving with an id replaces that entry in place and keeps the id', () => {
  const list = [entry('a', 'One'), entry('b', 'Two'), entry('c', 'Three')];
  const next = saveFilter(list, ' Zwei ', some, 'b');
  assert.deepEqual(next, [entry('a', 'One'), entry('b', 'Zwei', some), entry('c', 'Three')]);
});

test('an entry may keep its own name, also in other case', () => {
  const list = [entry('a', 'One'), entry('b', 'Two')];
  assert.deepEqual(saveFilter(list, 'Two', some, 'b')[1], entry('b', 'Two', some));
  assert.equal(saveFilter(list, 'TWO', some, 'b')[1].name, 'TWO');
});

test('a name used by another entry is refused without regard to case', () => {
  const list = [entry('a', 'One'), entry('b', 'Two')];
  assert.throws(() => saveFilter(list, 'one', none), new Error('A filter with this name already exists'));
  assert.throws(() => saveFilter(list, ' ONE ', none), new Error('A filter with this name already exists'));
  assert.throws(() => saveFilter(list, 'One', none, 'b'), new Error('A filter with this name already exists'));
});

test('an empty or blank name is refused', () => {
  assert.throws(() => saveFilter([], '', none), new Error('Give the filter a name'));
  assert.throws(() => saveFilter([entry('a', 'One')], '   ', none, 'a'), new Error('Give the filter a name'));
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
