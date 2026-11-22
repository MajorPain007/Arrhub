import { test } from 'node:test';
import assert from 'node:assert/strict';
import { examplesPath } from './naming.ts';

const base = '/api/i/sonarr/api/v3';

test('the examples path carries all naming values including the id in the order of the object', () => {
  assert.equal(
    examplesPath(base, { renameEpisodes: true, standardEpisodeFormat: '{Series Title}', id: 1 }),
    '/api/i/sonarr/api/v3/config/naming/examples?renameEpisodes=true&standardEpisodeFormat=%7BSeries+Title%7D&id=1',
  );
});

test('booleans and numbers become strings', () => {
  assert.equal(
    examplesPath(base, { renameMovies: false, colonReplacementFormat: 4, id: 9 }),
    '/api/i/sonarr/api/v3/config/naming/examples?renameMovies=false&colonReplacementFormat=4&id=9',
  );
});

test('the input is not changed', () => {
  const naming = { a: 'b', id: 2 };
  examplesPath(base, naming);
  assert.deepEqual(naming, { a: 'b', id: 2 });
});
