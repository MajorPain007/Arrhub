import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPersonList, personList } from './importlist.ts';
import type { Provider } from './providers.ts';

const provider = (implementation: string, person?: unknown): Provider => ({ name: '', implementation, implementationName: implementation, fields: [{ name: 'personCast', value: true }, { name: 'personId', value: person }] }) as unknown as Provider;

test('a person counts as followed only through their own TMDb person list', () => {
  const lists = [provider('TMDbUserImport', '7'), provider('TMDbPersonImport', '12')];
  assert.equal(personList(lists, 12), lists[1]);
  assert.equal(personList(lists, 7), undefined);
  assert.equal(personList(null, 12), undefined);
});

test('a new person list is filled in with name and id and leaves the schema alone', () => {
  const schemas = [provider('TMDbUserImport'), provider('TMDbPersonImport')];
  const made = newPersonList(schemas, 'Leonardo DiCaprio', 6193);
  assert.equal(made.name, 'Leonardo DiCaprio - 6193');
  assert.deepEqual(made.fields.map((f) => f.value), [true, '6193']);
  assert.equal(schemas[1].fields[1].value, undefined);
});
