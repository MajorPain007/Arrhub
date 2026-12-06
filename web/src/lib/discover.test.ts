import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discoverFilters, discoverRaw, discoverState, discoverUrl, type DiscoverFilter } from './discover.ts';

test('the url asks for recommendations and encodes the instance', () => {
  assert.equal(discoverUrl('radarr'), '/api/i/radarr/api/v3/importlist/movie?includeRecommendations=true&includeTrending=true&includePopular=true');
  assert.equal(discoverUrl('a b/1'), '/api/i/a%20b%2F1/api/v3/importlist/movie?includeRecommendations=true&includeTrending=true&includePopular=true');
});

test('the filters come in a fixed order with labels', () => {
  assert.deepEqual(discoverFilters, [
    { key: 'all', label: 'All' },
    { key: 'recommendations', label: 'Recommendations' },
    { key: 'trending', label: 'Trending' },
    { key: 'popular', label: 'Popular' },
    { key: 'lists', label: 'From lists' },
  ]);
});

const items = [
  { id: 1, isRecommendation: true },
  { id: 2, isTrending: true },
  { id: 3, isPopular: true },
  { id: 4, lists: [1] },
  { id: 5, lists: [] },
  { id: 6 },
  { id: 7, isRecommendation: true, isTrending: true, isPopular: true, lists: [2, 3] },
  { id: 8, isRecommendation: false, isTrending: false, isPopular: false },
];

const ids = (filter: DiscoverFilter) => discoverRaw(items, filter).map((r) => r.id);

test('each filter keeps the matching entries in order', () => {
  assert.deepEqual(ids('all'), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(ids('recommendations'), [1, 7]);
  assert.deepEqual(ids('trending'), [2, 7]);
  assert.deepEqual(ids('popular'), [3, 7]);
  assert.deepEqual(ids('lists'), [4, 7]);
});

test('empty input gives empty output for every filter', () => {
  for (const f of discoverFilters) assert.deepEqual(discoverRaw([], f.key), []);
});

test('a non-array lists value does not count', () => {
  assert.deepEqual(discoverRaw([{ id: 1, lists: 'x' }, { id: 2, lists: null }, { id: 3, lists: 1 }], 'lists'), []);
});

test('the state is added, excluded or new', () => {
  assert.equal(discoverState({ isExisting: true }), 'added');
  assert.equal(discoverState({ isExisting: true, isExcluded: true }), 'added');
  assert.equal(discoverState({ isExcluded: true }), 'excluded');
  assert.equal(discoverState({ isExisting: false, isExcluded: false }), 'new');
  assert.equal(discoverState({}), 'new');
});
