import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as lib from './library.ts';

const sonarrKeys = 'monitored title network language profile next previous added seasons episodes count latest path size tags rating'.split(' ');
const radarrKeys = 'monitored title studio profile added year inCinemas digital physical tmdb imdb tomato trakt popularity path size certification originalTitle language runtime minAvailability collection tags'.split(' ');

const sonarr = (rows: Record<string, unknown>[]) =>
  lib.libraryItems('sonarr', rows.map((r, n) => ({ id: n + 1, title: `T${n + 1}`, year: 2000, status: 'continuing', monitored: true, added: '2020-01-01T00:00:00Z', qualityProfileId: 1, tags: [], ...r })) as never);
const radarr = (rows: Record<string, unknown>[]) =>
  lib.libraryItems('radarr', rows.map((r, n) => ({ id: n + 1, title: `M${n + 1}`, year: 2000, status: 'released', monitored: true, added: '2020-01-01T00:00:00Z', qualityProfileId: 1, tags: [], ...r })) as never);
const ids = (l: { id: number }[]) => l.map((i) => i.id);
const order = (items: lib.LibItem[], key: string, dir: 'asc' | 'desc' = 'asc', ctx?: never) => ids((lib.sortItems as (...a: unknown[]) => lib.LibItem[])(items, key, dir, ctx));

test('sortOptions lists the Sonarr keys in order', () => {
  const o = lib.sortOptions('sonarr');
  assert.equal(o.length, sonarrKeys.length);
  assert.deepEqual(o.map((x) => x.key), sonarrKeys);
  assert.equal(o[0].label, 'Monitored/Status');
  assert.equal(o.find((x) => x.key === 'count')?.label, 'Episode Count');
  assert.equal(o.find((x) => x.key === 'language')?.label, 'Original Language');
});

test('sortOptions lists the Radarr keys in order', () => {
  const o = lib.sortOptions('radarr');
  assert.deepEqual(o.map((x) => x.key), radarrKeys);
  assert.equal(o.find((x) => x.key === 'tomato')?.label, 'Tomato Rating');
  assert.equal(o.find((x) => x.key === 'minAvailability')?.label, 'Minimum Availability');
});

test('sortStoreKey is per type', () => {
  assert.equal(lib.sortStoreKey('sonarr'), 'arrhub.library.sort.sonarr');
  assert.equal(lib.sortStoreKey('radarr'), 'arrhub.library.sort.radarr');
});

test('storedSort reads a valid choice', () => {
  assert.deepEqual(lib.storedSort('sonarr', JSON.stringify({ key: 'rating', direction: 'desc' })), { key: 'rating', direction: 'desc' });
  assert.deepEqual(lib.storedSort('radarr', JSON.stringify({ key: 'tmdb', direction: 'asc' })), { key: 'tmdb', direction: 'asc' });
});

test('storedSort falls back to title ascending', () => {
  const dflt = { key: 'title', direction: 'asc' };
  for (const raw of [null, 'x', '[]', '5', 'null', JSON.stringify({ key: 'nope', direction: 'desc' }), JSON.stringify({ key: 'rating', direction: 'desc' })]) {
    assert.deepEqual(lib.storedSort('radarr', raw), dflt, String(raw));
  }
  assert.deepEqual(lib.storedSort('sonarr', JSON.stringify({ key: 'tmdb', direction: 'asc' })), dflt);
  assert.deepEqual(lib.storedSort('sonarr', JSON.stringify({ key: 'title', direction: 'sideways' })), dflt);
});

test('text keys sort without regard to case', () => {
  const items = sonarr([{ network: 'hbo' }, { network: 'ABC' }, { network: 'Cbs' }]);
  assert.deepEqual(order(items, 'network'), [2, 3, 1]);
  assert.deepEqual(order(items, 'network', 'desc'), [1, 3, 2]);
  const paths = sonarr([{ path: '/b' }, { path: '/A' }]);
  assert.deepEqual(order(paths, 'path'), [2, 1]);
  const langs = sonarr([{ originalLanguage: { name: 'german' } }, { originalLanguage: { name: 'English' } }]);
  assert.deepEqual(order(langs, 'language'), [2, 1]);
});

test('numeric keys sort numerically', () => {
  const items = sonarr([{ ratings: { value: 9 } }, { ratings: { value: 10 } }, { ratings: { value: 2 } }]);
  assert.deepEqual(order(items, 'rating'), [3, 1, 2]);
  assert.deepEqual(order(items, 'rating', 'desc'), [2, 1, 3]);
  const total = sonarr([{ statistics: { totalEpisodeCount: 100 } }, { statistics: { totalEpisodeCount: 9 } }]);
  assert.deepEqual(order(total, 'count'), [2, 1]);
  const latest = sonarr([{ seasons: [{ seasonNumber: 12 }] }, { seasons: [{ seasonNumber: 2 }] }]);
  assert.deepEqual(order(latest, 'latest'), [2, 1]);
  const seasons = sonarr([{ statistics: { seasonCount: 10 } }, { statistics: { seasonCount: 3 } }]);
  assert.deepEqual(order(seasons, 'seasons'), [2, 1]);
});

test('Radarr numeric keys sort numerically', () => {
  const m = radarr([{ ratings: { tmdb: { value: 7 }, imdb: { value: 9 }, rottenTomatoes: { value: 50 }, trakt: { value: 8 } }, popularity: 5, runtime: 100 }, { ratings: { tmdb: { value: 8 }, imdb: { value: 6 }, rottenTomatoes: { value: 90 }, trakt: { value: 2 } }, popularity: 50, runtime: 90 }]);
  assert.deepEqual(order(m, 'tmdb'), [1, 2]);
  assert.deepEqual(order(m, 'imdb'), [2, 1]);
  assert.deepEqual(order(m, 'tomato'), [1, 2]);
  assert.deepEqual(order(m, 'trakt'), [2, 1]);
  assert.deepEqual(order(m, 'popularity'), [1, 2]);
  assert.deepEqual(order(m, 'runtime'), [2, 1]);
});

test('date keys sort chronologically and keep empty dates last', () => {
  const items = sonarr([{ nextAiring: '2024-05-01T00:00:00Z' }, {}, { nextAiring: '2023-01-01T00:00:00Z' }]);
  assert.deepEqual(order(items, 'next'), [3, 1, 2]);
  assert.deepEqual(order(items, 'next', 'desc'), [1, 3, 2]);
  const prev = sonarr([{ previousAiring: '2024-05-01T00:00:00Z' }, {}, { previousAiring: '2023-01-01T00:00:00Z' }]);
  assert.deepEqual(order(prev, 'previous'), [3, 1, 2]);
  assert.deepEqual(order(prev, 'previous', 'desc'), [1, 3, 2]);
});

test('Radarr release dates sort with empty dates last', () => {
  const m = radarr([{ inCinemas: '2020-01-01T00:00:00Z', digitalRelease: '2021-01-01T00:00:00Z' }, {}, { inCinemas: '2019-01-01T00:00:00Z', digitalRelease: '2022-01-01T00:00:00Z', physicalRelease: '2023-01-01T00:00:00Z' }]);
  assert.deepEqual(order(m, 'inCinemas'), [3, 1, 2]);
  assert.deepEqual(order(m, 'inCinemas', 'desc'), [1, 3, 2]);
  assert.deepEqual(order(m, 'digital', 'desc'), [3, 1, 2]);
  assert.deepEqual(order(m, 'physical'), [3, 1, 2]);
  assert.deepEqual(order(m, 'physical', 'desc'), [3, 1, 2]);
});

test('ties fall back to the id ascending in both directions', () => {
  const items = sonarr([{ network: 'X' }, { network: 'X' }, { network: 'X' }]);
  assert.deepEqual(order(items, 'network'), [1, 2, 3]);
  assert.deepEqual(order(items, 'network', 'desc'), [1, 2, 3]);
});

test('monitored sorts unmonitored before monitored, then by status', () => {
  const items = sonarr([{ monitored: true, status: 'continuing' }, { monitored: false, status: 'ended' }, { monitored: true, status: 'ended' }, { monitored: false, status: 'continuing' }]);
  const asc = order(items, 'monitored');
  assert.deepEqual(asc.slice(0, 2).sort(), [2, 4]);
  assert.deepEqual(asc.slice(2).sort(), [1, 3]);
  assert.deepEqual(asc, [4, 2, 1, 3]);
  assert.deepEqual(order(items, 'monitored', 'desc').slice(0, 2).sort(), [1, 3]);
});

test('episodes sorts by the share of files, 0 without episodes', () => {
  const items = sonarr([
    { statistics: { episodeCount: 10, episodeFileCount: 5 } },
    { statistics: { episodeCount: 0, episodeFileCount: 0 } },
    { statistics: { episodeCount: 4, episodeFileCount: 4 } },
    { statistics: { episodeCount: 100, episodeFileCount: 10 } },
  ]);
  assert.deepEqual(order(items, 'episodes'), [2, 4, 1, 3]);
  assert.deepEqual(order(items, 'episodes', 'desc'), [3, 1, 4, 2]);
});

test('tags sort by the number of tag ids', () => {
  const items = sonarr([{ tags: [1, 2, 3] }, { tags: [] }, { tags: [4] }]);
  assert.deepEqual(order(items, 'tags'), [2, 3, 1]);
  assert.deepEqual(order(items, 'tags', 'desc'), [1, 3, 2]);
});

test('profile sorts by id without context and by name with context', () => {
  const items = sonarr([{ qualityProfileId: 2 }, { qualityProfileId: 3 }, { qualityProfileId: 1 }]);
  assert.deepEqual(order(items, 'profile'), [3, 1, 2]);
  const profiles = new Map([[1, 'Zeta'], [2, 'alpha'], [3, 'Mid']]);
  assert.deepEqual(order(items, 'profile', 'asc', { profiles, tags: new Map() } as never), [1, 2, 3]);
});

test('profile with context puts the name order first', () => {
  const items = sonarr([{ qualityProfileId: 1 }, { qualityProfileId: 2 }]);
  const profiles = new Map([[1, 'Zeta'], [2, 'Alpha']]);
  assert.deepEqual(order(items, 'profile', 'asc', { profiles, tags: new Map() } as never), [2, 1]);
  assert.deepEqual(order(items, 'profile', 'desc', { profiles, tags: new Map() } as never), [1, 2]);
});

test('existing keys and Radarr text keys still sort', () => {
  const m = radarr([{ studio: 'b', certification: 'R', collection: { title: 'z' } }, { studio: 'A', certification: 'PG', collection: { title: 'Y' } }]);
  assert.deepEqual(order(m, 'studio'), [2, 1]);
  assert.deepEqual(order(m, 'certification'), [2, 1]);
  assert.deepEqual(order(m, 'collection'), [2, 1]);
  assert.deepEqual(order(m, 'title', 'desc'), [2, 1]);
  const o = radarr([{ originalTitle: 'b', minimumAvailability: 'released' }, { originalTitle: 'A', minimumAvailability: 'announced' }]);
  assert.deepEqual(order(o, 'originalTitle'), [2, 1]);
  assert.deepEqual(order(o, 'minAvailability').length, 2);
});

test('sorting does not change the input and handles empty lists', () => {
  const items = sonarr([{ network: 'b' }, { network: 'a' }]);
  const copy = [...items];
  lib.sortItems(items, 'network', 'asc');
  assert.deepEqual(items, copy);
  assert.deepEqual(lib.sortItems([], 'rating', 'desc'), []);
});
