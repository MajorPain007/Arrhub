import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoTagBase, blankAutoTag, conditionSummary, fillChoices, newCondition, type Choices, type Spec } from './autotag.ts';
import type { Field } from './schema.ts';

const schema: Spec = {
  implementation: 'GenreSpecification',
  implementationName: 'Genre',
  name: '',
  negate: true,
  required: true,
  fields: [{ name: 'value', type: 'tag', value: ['a'] }],
};

const choices: Choices = {
  profiles: [{ id: 3, name: 'HD' }, { id: 4, name: 'UHD' }],
  roots: [{ path: '/tv' }, { path: '/movies' }],
  tags: [{ id: 9, label: 'kids' }, { id: 10, label: 'anime' }],
};

test('the base path goes through the proxy of the instance', () => {
  assert.equal(autoTagBase('sonarr'), '/api/i/sonarr/api/v3/autotagging');
  assert.equal(autoTagBase('radarr-4k'), '/api/i/radarr-4k/api/v3/autotagging');
});

test('a blank auto tag', () => {
  assert.deepEqual(blankAutoTag(), { name: '', removeTagsAutomatically: false, tags: [], specifications: [] });
  assert.notEqual(blankAutoTag().tags, blankAutoTag().tags);
});

test('a new condition is a deep copy named like the implementation, not negated, not required', () => {
  const c = newCondition(schema);
  assert.equal(c.name, 'Genre');
  assert.equal(c.negate, false);
  assert.equal(c.required, false);
  assert.equal(c.implementation, 'GenreSpecification');
  assert.deepEqual(c.fields, schema.fields);
  assert.notEqual(c.fields, schema.fields);
  assert.notEqual(c.fields[0], schema.fields[0]);
  (c.fields[0].value as string[]).push('b');
  assert.deepEqual(schema.fields[0].value, ['a']);
  assert.equal(schema.name, '');
  assert.equal(schema.negate, true);
});

test('quality profile fields become selects with ids as values', () => {
  const [f] = fillChoices([{ name: 'value', type: 'qualityProfile', value: 3 }], choices);
  assert.equal(f.type, 'select');
  assert.deepEqual(f.selectOptions!.map((o) => [o.value, o.name]), [[3, 'HD'], [4, 'UHD']]);
});

test('root folder fields use the paths', () => {
  const [f] = fillChoices([{ name: 'value', type: 'rootFolder', value: '/tv' }], choices);
  assert.equal(f.type, 'select');
  assert.deepEqual(f.selectOptions!.map((o) => [o.value, o.name]), [['/tv', '/tv'], ['/movies', '/movies']]);
});

test('series and movie tag fields use tag ids and labels', () => {
  for (const type of ['seriesTag', 'movieTag']) {
    const [f] = fillChoices([{ name: 'value', type, value: 9 }], choices);
    assert.equal(f.type, 'select', type);
    assert.deepEqual(f.selectOptions!.map((o) => [o.value, o.name]), [[9, 'kids'], [10, 'anime']]);
  }
});

test('other fields stay and the input is not changed', () => {
  const input: Field[] = [
    { name: 'a', type: 'textbox', value: 'x' },
    { name: 'b', type: 'qualityProfile', value: 3 },
    { name: 'c', type: 'select', value: 1, selectOptions: [{ value: 1, name: 'one' }] },
  ];
  const copy = JSON.parse(JSON.stringify(input));
  const out = fillChoices(input, choices);
  assert.deepEqual(input, copy);
  assert.deepEqual(out[0], input[0]);
  assert.deepEqual(out[2], input[2]);
  assert.equal(out.length, 3);
  assert.equal(out[1].name, 'b');
  assert.equal(out[1].value, 3);
});

test('the summary shows negate and required', () => {
  const base = { ...schema, name: 'Kids' };
  assert.equal(conditionSummary({ ...base, negate: false, required: false }), 'Kids');
  assert.equal(conditionSummary({ ...base, negate: true, required: false }), 'Kids (negated)');
  assert.equal(conditionSummary({ ...base, negate: false, required: true }), 'Kids (required)');
  assert.equal(conditionSummary({ ...base, negate: true, required: true }), 'Kids (negated) (required)');
});

test('the schema default 0 of a quality profile or tag condition is shown as a dash, not as a raw value', () => {
  for (const type of ['qualityProfile', 'seriesTag', 'movieTag']) {
    const [f] = fillChoices([{ name: 'value', type, value: 0 }], choices);
    assert.deepEqual(f.selectOptions![0], { value: 0, name: '–' }, type);
    assert.equal(f.selectOptions!.length, 3, type);
  }
  const [known] = fillChoices([{ name: 'value', type: 'qualityProfile', value: 3 }], choices);
  assert.equal(known.selectOptions!.length, 2);
});
