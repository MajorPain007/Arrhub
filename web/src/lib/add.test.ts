import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addCall, addUrls, lookupResults, type AddForm } from './add.ts';

const form: AddForm = { rootFolder: '/tv', profile: 4, seriesType: 'anime', seasonFolder: false, monitor: 'future', monitorNewItems: 'none', movieMonitor: 'movieAndCollection', searchCutoff: false, availability: 'inCinemas', tags: [2, 3], search: true };

test('urls ask the instance for the lookup, root folders, profiles and tags', () => {
  assert.deepEqual(addUrls('sonarr', 'sonarr-4k'), { lookup: '/api/i/sonarr-4k/api/v3/series/lookup?term=', rootFolders: '/api/i/sonarr-4k/api/v3/rootfolder', profiles: '/api/i/sonarr-4k/api/v3/qualityprofile', tags: '/api/i/sonarr-4k/api/v3/tag', create: '/api/i/sonarr-4k/api/v3/series' });
  assert.equal(addUrls('radarr', 'radarr').lookup, '/api/i/radarr/api/v3/movie/lookup?term=');
  assert.equal(addUrls('radarr', 'radarr').create, '/api/i/radarr/api/v3/movie');
});

test('results mark titles the instance already has and need a database id', () => {
  const r = lookupResults('sonarr', [
    { title: 'Breaking Bad', year: 2008, overview: 'o', tvdbId: 81189, id: 5 },
    { title: 'New Show', year: 2020, tvdbId: 7 },
    { title: 'No id' },
  ]);
  assert.deepEqual(r.map((x) => [x.key, x.title, x.year, x.overview, x.id]), [['81189', 'Breaking Bad', 2008, 'o', 5], ['7', 'New Show', 2020, '', 0]]);
  assert.deepEqual(lookupResults('radarr', [{ title: 'Inception', year: 2010, tmdbId: 27205, id: 0 }]).map((x) => [x.key, x.id]), [['27205', 0]]);
});

test('a series is added with exactly the chosen values and without the suggested path', () => {
  const [r] = lookupResults('sonarr', [{ title: 'Show', tvdbId: 7, path: '/other/Show', added: '2020-01-01', id: 0, seasons: [{ seasonNumber: 1 }] }]);
  const c = addCall('sonarr', 'sonarr', r, form);
  assert.equal(c.method, 'POST');
  assert.equal(c.path, '/api/i/sonarr/api/v3/series');
  assert.deepEqual(c.body, {
    title: 'Show', tvdbId: 7, seasons: [{ seasonNumber: 1 }],
    qualityProfileId: 4, rootFolderPath: '/tv', seasonFolder: false, seriesType: 'anime', monitorNewItems: 'none', monitored: true, tags: [2, 3],
    addOptions: { monitor: 'future', searchForMissingEpisodes: true, searchForCutoffUnmetEpisodes: false },
  });
});

test('a movie is added with the minimum availability and without a search when off', () => {
  const [r] = lookupResults('radarr', [{ title: 'Film', tmdbId: 9, path: '/other/Film', id: 0 }]);
  const c = addCall('radarr', 'radarr', r, { ...form, search: false });
  assert.equal(c.path, '/api/i/radarr/api/v3/movie');
  assert.deepEqual(c.body, {
    title: 'Film', tmdbId: 9,
    qualityProfileId: 4, rootFolderPath: '/tv', minimumAvailability: 'inCinemas', monitored: true, tags: [2, 3],
    addOptions: { monitor: 'movieAndCollection', searchForMovie: false },
  });
});

test('lookupResults keeps the first of results with the same id, so Discover and Add get unique keys', () => {
  const r = lookupResults('radarr', [{ title: 'A', tmdbId: 5 }, { title: 'A again', tmdbId: 5 }, { title: 'B', tmdbId: 6 }]);
  assert.deepEqual(r.map((x) => [x.key, x.title]), [['5', 'A'], ['6', 'B']]);
});
