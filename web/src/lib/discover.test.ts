import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Result } from './add.ts';
import { addAllCall, discoverUrl, excludeCall, filterSuggestions, keptDiscover, sortSuggestions, suggestionOf, type Suggestion } from './discover.ts';

const make = (id: number, raw: Record<string, unknown> = {}): Suggestion => suggestionOf({ key: String(id), title: `M${id}`, year: 2000 + id, raw } as unknown as Result);
const keys = (list: Suggestion[]) => list.map((s) => s.key);

test('the url says which suggestions Radarr adds and encodes the instance', () => {
  assert.equal(discoverUrl('a b/1', { recommendations: true, trending: false, popular: true }), '/api/i/a%20b%2F1/api/v3/importlist/movie?includeRecommendations=true&includeTrending=false&includePopular=true');
});

test('the filters show all, popular, trending or neither added nor excluded movies', () => {
  const list = [make(1, { isTrending: true }), make(2, { isPopular: true, isExisting: true }), make(3, { isExcluded: true }), make(4)];
  assert.deepEqual(keys(filterSuggestions(list, 'all')), ['1', '2', '3', '4']);
  assert.deepEqual(keys(filterSuggestions(list, 'popular')), ['2']);
  assert.deepEqual(keys(filterSuggestions(list, 'trending')), ['1']);
  assert.deepEqual(keys(filterSuggestions(list, 'fresh')), ['1', '4']);
});

test('gaps in the answer of Radarr become empty values', () => {
  const s = make(1, { genres: null, ratings: { tmdb: {} } });
  assert.deepEqual([s.studio, s.genres, s.certification, s.ratings], ['', [], '', { tmdb: 0, imdb: 0, tomato: 0 }]);
});

test('suggestions sort in both directions, equal ones by title', () => {
  const list = [make(1, { popularity: 5, status: 'released' }), make(2, { popularity: 9, status: 'announced' }), make(3, { popularity: 5, status: 'inCinemas' })];
  assert.deepEqual(keys(sortSuggestions(list, 'popularity', true)), ['2', '1', '3']);
  assert.deepEqual(keys(sortSuggestions(list, 'popularity', false)), ['1', '3', '2']);
  assert.deepEqual(keys(sortSuggestions(list, 'status', false)), ['2', '3', '1']);
});

test('stored options keep new defaults, broken ones start fresh', () => {
  assert.equal(keptDiscover(null).filter, 'fresh');
  assert.equal(keptDiscover('{oops').view, 'overview');
  const kept = keptDiscover(JSON.stringify({ view: 'table', options: { imdb: true } }));
  assert.deepEqual([kept.view, kept.options.imdb, kept.options.year], ['table', true, true]);
});

test('excluding sends TMDb id, title and year, adding one entry per movie', () => {
  const chosen = [make(1), make(2)];
  assert.deepEqual(excludeCall('radarr', chosen), {
    method: 'POST',
    path: '/api/i/radarr/api/v3/exclusions/bulk',
    body: [{ tmdbId: 1, movieTitle: 'M1', movieYear: 2001 }, { tmdbId: 2, movieTitle: 'M2', movieYear: 2002 }],
  });
  const add = addAllCall('radarr', chosen, { movieMonitor: 'movieOnly', profile: 4, availability: 'released', rootFolder: '/movies', search: false });
  assert.equal(add.path, '/api/i/radarr/api/v3/importlist/movie');
  assert.equal((add.body as unknown[]).length, 2);
});
