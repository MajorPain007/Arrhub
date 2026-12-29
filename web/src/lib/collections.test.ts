import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectionEditCall, collectionRows, collectionsEditCall, collectionsUrl, libraryByTmdb, type CollectionRow } from './collections.ts';

const movie = (tmdbId: number, isExisting: boolean, extra: Record<string, unknown> = {}) => ({ tmdbId, title: `M${tmdbId}`, year: 2000 + tmdbId, isExisting, ...extra });

const rowOf = (raw: Record<string, unknown>): CollectionRow => collectionRows([raw])[0];

test('the url is encoded per instance', () => {
  assert.equal(collectionsUrl('radarr'), '/api/i/radarr/api/v3/collection');
  assert.equal(collectionsUrl('a b/1'), '/api/i/a%20b%2F1/api/v3/collection');
});

test('no rows give no rows', () => {
  assert.deepEqual(collectionRows([]), []);
});

test('rows sort by sortTitle, then title, ignoring case', () => {
  const rows = collectionRows([
    { id: 1, title: 'Zed', sortTitle: 'alpha' },
    { id: 2, title: 'beta' },
    { id: 3, title: 'Gamma', sortTitle: 'Gamma' },
    { id: 4, title: 'Alpine' },
  ]);
  assert.deepEqual(rows.map((r) => r.id), [1, 4, 2, 3]);
});

test('counts come from the movies, not from missingMovies', () => {
  const r = rowOf({ id: 1, title: 'T', missingMovies: 99, movies: [movie(1, true), movie(2, false), movie(3, true), movie(4, false), movie(5, false)] });
  assert.equal(r.total, 5);
  assert.equal(r.owned, 2);
  assert.equal(r.missing, 3);
});

test('movies keep the order of the app and carry their fields', () => {
  const m = movie(9, false, { extra: 1 });
  const r = rowOf({ id: 1, title: 'T', movies: [movie(3, true), m, movie(1, false)] });
  assert.deepEqual(r.movies.map((x) => x.tmdbId), [3, 9, 1]);
  assert.equal(r.movies[1].title, 'M9');
  assert.equal(r.movies[1].year, 2009);
  assert.equal(r.movies[1].isExisting, false);
  assert.equal(r.movies[1].raw, m);
});

test('missing fields get empty values', () => {
  const r = rowOf({ id: 5, title: 'Only' });
  assert.deepEqual(r.movies, []);
  assert.deepEqual(r.tags, []);
  assert.equal(r.overview, '');
  assert.equal(r.monitored, false);
  assert.equal(r.searchOnAdd, false);
  assert.equal(r.owned, 0);
  assert.equal(r.missing, 0);
  assert.equal(r.total, 0);
  assert.equal(r.qualityProfileId, 0);
  assert.equal(r.rootFolderPath, '');
  assert.equal(r.minimumAvailability, '');
});

test('settings are mapped and the raw object is kept', () => {
  const raw = { id: 7, title: 'T', overview: 'o', monitored: true, searchOnAdd: true, qualityProfileId: 4, rootFolderPath: '/m', minimumAvailability: 'released', tags: [1, 2] };
  const r = rowOf(raw);
  assert.equal(r.id, 7);
  assert.equal(r.title, 'T');
  assert.equal(r.overview, 'o');
  assert.equal(r.monitored, true);
  assert.equal(r.searchOnAdd, true);
  assert.equal(r.qualityProfileId, 4);
  assert.equal(r.rootFolderPath, '/m');
  assert.equal(r.minimumAvailability, 'released');
  assert.deepEqual(r.tags, [1, 2]);
  assert.equal(r.raw, raw);
});

test('the edit call overlays only the given fields on the original', () => {
  const raw = { id: 7, title: 'T', monitored: false, images: [1], movies: [], qualityProfileId: 1 };
  const r = rowOf(raw);
  const call = collectionEditCall('rad arr', r, { monitored: true, tags: [3] });
  assert.equal(call.method, 'PUT');
  assert.equal(call.path, '/api/i/rad%20arr/api/v3/collection/7');
  assert.deepEqual(call.body, { ...raw, monitored: true, tags: [3] });
  assert.equal(raw.monitored, false);
  assert.equal(r.monitored, false);
  assert.deepEqual(raw, { id: 7, title: 'T', monitored: false, images: [1], movies: [], qualityProfileId: 1 });
});

test('an empty edit sends the original unchanged', () => {
  const raw = { id: 2, title: 'T', x: 1 };
  assert.deepEqual(collectionEditCall('r', rowOf(raw), {}).body, raw);
});

test('a bulk edit sends the ids and only the chosen changes', () => {
  assert.deepEqual(collectionsEditCall('radarr', [3, 4], { monitored: true, monitorMovies: false }), { method: 'PUT', path: '/api/i/radarr/api/v3/collection', body: { collectionIds: [3, 4], monitored: true, monitorMovies: false } });
});

test('libraryByTmdb maps tmdb ids to library ids', () => {
  assert.deepEqual([...libraryByTmdb([])], []);
  const map = libraryByTmdb([{ id: 1, tmdbId: 11 }, { id: 2, tmdbId: 22 }]);
  assert.equal(map.get(11), 1);
  assert.equal(map.get(22), 2);
  assert.equal(map.get(33), undefined);
  assert.equal(map.size, 2);
});
