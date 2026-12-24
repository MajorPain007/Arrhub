import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftOf, failuresFor, fieldsFrom, isShown, kindOf, optionsOf, otherFailures, type Failure, type Field } from './schema.ts';

const options = [
  { value: -100, name: 'Default', order: -100 },
  { value: -2, name: 'Paused', order: -2 },
  { value: 0, name: 'Normal', order: 0 },
];

const fields = (): Field[] => [
  { order: 0, name: 'host', label: 'Host', value: 'localhost', type: 'textbox' },
  { order: 1, name: 'port', label: 'Port', value: 8080, type: 'textbox' },
  { order: 2, name: 'useSsl', label: 'Use SSL', helpText: 'Use secure connection', value: false, type: 'checkbox' },
  { order: 3, name: 'apiKey', label: 'API Key', value: '********', type: 'textbox', privacy: 'apiKey' },
  { order: 4, name: 'password', label: 'Password', type: 'password', privacy: 'password' },
  { order: 5, name: 'priority', label: 'Priority', value: -100, type: 'select', selectOptions: options },
  { order: 6, name: 'categories', type: 'select', value: [23, 21], selectOptions: options },
  { order: 7, name: 'recipients', type: 'tag', value: ['a@x.de', 'b@x.de'] },
  { order: 8, name: 'headers', type: 'keyValueList', value: [{ key: 'X', value: 'y' }] },
  { order: 9, name: 'ratio', type: 'number', isFloat: true, value: null },
  { order: 10, name: 'server', type: 'select', value: null, selectOptionsProviderAction: 'servers' },
  { order: 11, name: 'login', type: 'oAuth', value: 'token' },
];

test('field types map to the editor kinds, secrets by privacy or password type', () => {
  assert.equal(kindOf({ name: 'a', type: 'textbox' }), 'text');
  assert.equal(kindOf({ name: 'a', type: 'url' }), 'text');
  assert.equal(kindOf({ name: 'a', type: 'path' }), 'text');
  assert.equal(kindOf({ name: 'a', type: 'filePath' }), 'text');
  assert.equal(kindOf({ name: 'a', type: 'textbox', privacy: 'apiKey' }), 'secret');
  assert.equal(kindOf({ name: 'a', type: 'textbox', privacy: 'password' }), 'secret');
  assert.equal(kindOf({ name: 'a', type: 'password' }), 'secret');
  assert.equal(kindOf({ name: 'a', type: 'number' }), 'number');
  assert.equal(kindOf({ name: 'a', type: 'checkbox' }), 'checkbox');
  assert.equal(kindOf({ name: 'a', type: 'tag' }), 'tag');
  assert.equal(kindOf({ name: 'a', type: 'textArea' }), 'textarea');
  assert.equal(kindOf({ name: 'a', type: 'keyValueList' }), 'keyValue');
});

test('a select is multi when its value is an array, other types are unsupported', () => {
  assert.equal(kindOf({ name: 'a', type: 'select', value: 1 }), 'select');
  assert.equal(kindOf({ name: 'a', type: 'select', value: null }), 'select');
  assert.equal(kindOf({ name: 'a', type: 'select', value: [1] }), 'multi');
  for (const type of ['oAuth', 'device', 'captcha', 'action', 'info']) {
    assert.equal(kindOf({ name: 'a', type }), 'unsupported');
  }
});

test('hidden fields are not shown and hiddenIfNotSet only when a value exists', () => {
  assert.equal(isShown({ name: 'a', type: 'textbox', hidden: 'hidden', value: 'x' }), false);
  assert.equal(isShown({ name: 'a', type: 'textbox', hidden: 'hiddenIfNotSet' }), false);
  assert.equal(isShown({ name: 'a', type: 'textbox', hidden: 'hiddenIfNotSet', value: null }), false);
  assert.equal(isShown({ name: 'a', type: 'textbox', hidden: 'hiddenIfNotSet', value: '' }), false);
  assert.equal(isShown({ name: 'a', type: 'tag', hidden: 'hiddenIfNotSet', value: [] }), false);
  assert.equal(isShown({ name: 'a', type: 'textbox', hidden: 'hiddenIfNotSet', value: 'x' }), true);
  assert.equal(isShown({ name: 'a', type: 'textbox', hidden: 'visible' }), true);
  assert.equal(isShown({ name: 'a', type: 'textbox' }), true);
});

test('the draft holds editor values for supported fields only', () => {
  const draft = draftOf(fields());
  assert.deepEqual(draft, {
    host: 'localhost',
    port: '8080',
    useSsl: false,
    apiKey: '********',
    password: '',
    priority: '-100',
    categories: [23, 21],
    recipients: 'a@x.de, b@x.de',
    headers: [{ key: 'X', value: 'y' }],
    ratio: '',
    server: '',
  });
  assert.equal('login' in draft, false);
});

test('the multi draft is a copy of the values', () => {
  const list = fields();
  const draft = draftOf(list);
  (draft.categories as unknown[]).push(99);
  assert.deepEqual(list[6].value, [23, 21]);
});

test('an untouched draft gives back the original fields exactly', () => {
  const list = fields();
  const result = fieldsFrom(list, draftOf(list));
  assert.deepEqual(result, fields());
  assert.equal(result.find((f) => f.name === 'ratio')?.value, null);
  assert.equal(result.find((f) => f.name === 'apiKey')?.value, '********');
  assert.equal(result.find((f) => f.name === 'port')?.value, 8080);
  assert.equal('value' in result.find((f) => f.name === 'password')!, false);
});

test('saving does not mutate the input and keeps order and the other field properties', () => {
  const list = fields();
  const draft = { ...draftOf(list), host: 'nas', useSsl: true };
  const result = fieldsFrom(list, draft);
  assert.deepEqual(list, fields());
  assert.notEqual(result, list);
  assert.deepEqual(result.map((f) => f.name), list.map((f) => f.name));
  assert.equal(result[0].value, 'nas');
  assert.equal(result[0].label, 'Host');
  assert.equal(result[2].value, true);
  assert.equal(result[2].helpText, 'Use secure connection');
});

test('a changed secret is sent and an untouched masked one is sent back unchanged', () => {
  const list = fields();
  const changed = fieldsFrom(list, { ...draftOf(list), password: 'hunter2', apiKey: 'new-key' });
  assert.equal(changed.find((f) => f.name === 'password')?.value, 'hunter2');
  assert.equal(changed.find((f) => f.name === 'apiKey')?.value, 'new-key');
  const same = fieldsFrom(list, draftOf(list));
  assert.equal(same.find((f) => f.name === 'apiKey')?.value, '********');
});

test('numbers become null when empty, otherwise Number, floats included', () => {
  const list = fields();
  const draft = draftOf(list);
  assert.equal(fieldsFrom(list, { ...draft, ratio: '1.5' })[9].value, 1.5);
  assert.equal(fieldsFrom(list, { ...draft, ratio: '0' })[9].value, 0);
  const withValue: Field[] = [{ name: 'minimumSeeders', type: 'number', value: 1 }];
  assert.equal(fieldsFrom(withValue, { minimumSeeders: '' })[0].value, null);
  assert.equal(fieldsFrom(withValue, { minimumSeeders: '7' })[0].value, 7);
});

test('a select returns the own value of the chosen option, numbers stay numbers', () => {
  const list = fields();
  const draft = draftOf(list);
  assert.equal(fieldsFrom(list, { ...draft, priority: '-2' })[5].value, -2);
  assert.equal(fieldsFrom(list, { ...draft, priority: '0' })[5].value, 0);
  const text: Field[] = [{ name: 'mode', type: 'select', value: 'a', selectOptions: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] }];
  assert.equal(fieldsFrom(text, { mode: 'b' })[0].value, 'b');
});

test('a select with a number and no matching option stays a number, with a text it stays text', () => {
  const num: Field[] = [{ name: 'level', type: 'select', value: 3, selectOptions: [{ value: 1, name: 'One' }] }];
  assert.equal(fieldsFrom(num, { level: '5' })[0].value, 5);
  const text: Field[] = [{ name: 'mode', type: 'select', value: 'a', selectOptions: [{ value: 'a', name: 'A' }] }];
  assert.equal(fieldsFrom(text, { mode: '5' })[0].value, '5');
});

test('multi, tag and key value edits are converted back', () => {
  const list = fields();
  const draft = {
    ...draftOf(list),
    categories: [0, -2],
    recipients: ' x@y.de ,, z@y.de , ',
    headers: [{ key: 'A', value: '1' }, { key: '', value: 'dropped' }],
  };
  const result = fieldsFrom(list, draft);
  assert.deepEqual(result[6].value, [0, -2]);
  assert.deepEqual(result[7].value, ['x@y.de', 'z@y.de']);
  assert.deepEqual(result[8].value, [{ key: 'A', value: '1' }]);
});

test('unsupported fields are kept untouched even when the draft names them', () => {
  const list = fields();
  const result = fieldsFrom(list, { ...draftOf(list), login: 'changed' });
  assert.deepEqual(result[11], { order: 11, name: 'login', type: 'oAuth', value: 'token' });
  assert.equal(result.length, list.length);
});

test('failures are matched to a field by name ignoring case, the rest are general', () => {
  const failures: Failure[] = [
    { propertyName: 'Host', errorMessage: "'Host' must not be empty." },
    { propertyName: 'UseSsl', errorMessage: 'ssl', isWarning: true },
    { propertyName: '', errorMessage: 'Test was aborted' },
    { errorMessage: 'No name at all' },
    { propertyName: 'Unknown', errorMessage: 'Nobody owns this' },
  ];
  const list = fields();
  assert.deepEqual(failuresFor(failures, 'host').map((f) => f.errorMessage), ["'Host' must not be empty."]);
  assert.deepEqual(failuresFor(failures, 'useSsl').map((f) => f.errorMessage), ['ssl']);
  assert.deepEqual(failuresFor(failures, 'port'), []);
  assert.deepEqual(otherFailures(failures, list.map((f) => f.name)).map((f) => f.errorMessage), ['Test was aborted', 'No name at all', 'Nobody owns this']);
});

test('options of a provider action answer are read, missing ones give an empty list', () => {
  assert.deepEqual(optionsOf({ options: [{ value: 'abc', name: 'My Server' }] }), [{ value: 'abc', name: 'My Server' }]);
  assert.deepEqual(optionsOf({}), []);
  assert.deepEqual(optionsOf(null), []);
  assert.deepEqual(optionsOf('nope'), []);
});
