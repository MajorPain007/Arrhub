import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addCall, lookupResults, movieMonitors, newItems, tagCall, tagLabel, type AddForm } from './add.ts';

const form: AddForm = {
  rootFolder: '/tv', profile: 4, seriesType: 'anime', seasonFolder: false, monitor: 'future', availability: 'inCinemas', tags: [2, 3], search: true,
  monitorNewItems: 'none', searchCutoff: true, movieMonitor: 'movieAndCollection',
};

test('the new option lists have the Sonarr and Radarr values', () => {
  assert.deepEqual(newItems, ['all', 'none']);
  assert.deepEqual(movieMonitors, ['movieOnly', 'movieAndCollection', 'none']);
});

test('a series carries the new-season monitoring and the cutoff search', () => {
  const [r] = lookupResults('sonarr', [{ title: 'Show', tvdbId: 7, path: '/other', added: 'x', id: 0, images: [{ coverType: 'poster', url: '/MediaCoverProxy/a/b.jpg' }] }], 'sonarr');
  const c = addCall('sonarr', 'sonarr', r, form);
  assert.deepEqual(c.body, {
    title: 'Show', tvdbId: 7, images: [{ coverType: 'poster', url: '/MediaCoverProxy/a/b.jpg' }],
    qualityProfileId: 4, rootFolderPath: '/tv', seasonFolder: false, seriesType: 'anime', monitored: true, tags: [2, 3], monitorNewItems: 'none',
    addOptions: { monitor: 'future', searchForMissingEpisodes: true, searchForCutoffUnmetEpisodes: true },
  });
  const off = addCall('sonarr', 'sonarr', r, { ...form, searchCutoff: false, monitorNewItems: 'all', search: false }).body as Record<string, unknown>;
  assert.equal(off.monitorNewItems, 'all');
  assert.deepEqual(off.addOptions, { monitor: 'future', searchForMissingEpisodes: false, searchForCutoffUnmetEpisodes: false });
});

test('a movie carries the chosen monitor mode instead of a fixed one', () => {
  const [r] = lookupResults('radarr', [{ title: 'Film', tmdbId: 9, path: '/other', added: 'x', id: 0 }], 'radarr');
  const c = addCall('radarr', 'radarr', r, form);
  assert.deepEqual(c.body, {
    title: 'Film', tmdbId: 9,
    qualityProfileId: 4, rootFolderPath: '/tv', monitored: true, tags: [2, 3], minimumAvailability: 'inCinemas',
    addOptions: { monitor: 'movieAndCollection', searchForMovie: true },
  });
  const none = addCall('radarr', 'radarr', r, { ...form, movieMonitor: 'none', search: false }).body as Record<string, unknown>;
  assert.deepEqual(none.addOptions, { monitor: 'none', searchForMovie: false });
});

test('the add body holds only the raw lookup record, not the derived fields', () => {
  const [r] = lookupResults('sonarr', [{ title: 'S', tvdbId: 1, network: 'HBO', statistics: { seasonCount: 2 }, ratings: { value: 8 } }], 'x');
  const body = addCall('sonarr', 'x', r, form).body as Record<string, unknown>;
  for (const k of ['poster', 'rating', 'seasons', 'key', 'raw', 'path', 'added', 'id', 'year']) assert.ok(!(k in body), k);
  assert.equal(body.network, 'HBO');
  const [m] = lookupResults('radarr', [{ title: 'M', tmdbId: 1 }], 'x');
  const mb = addCall('radarr', 'x', m, form).body as Record<string, unknown>;
  for (const k of ['poster', 'rating', 'seasons', 'network', 'monitorNewItems']) assert.ok(!(k in mb), k);
});

test('tag labels are trimmed, lower case and joined with dashes', () => {
  assert.equal(tagLabel('  Kids  '), 'kids');
  assert.equal(tagLabel('Anime Kids'), 'anime-kids');
  assert.equal(tagLabel('a   b    c'), 'a-b-c');
  assert.equal(tagLabel('4k-hdr'), '4k-hdr');
  assert.equal(tagLabel('a-b'), 'a-b');
});

test('a tag label with other characters or no content is empty', () => {
  for (const bad of ['', '   ', 'a_b', 'a.b', 'Ärger', 'a/b', 'a&b', 'a,b', 'a\tb x!']) assert.equal(tagLabel(bad), '', JSON.stringify(bad));
});

test('creating a tag posts the label to the instance tag endpoint', () => {
  assert.deepEqual(tagCall('sonarr', 'kids'), { method: 'POST', path: '/api/i/sonarr/api/v3/tag', body: { label: 'kids' } });
  assert.equal(tagCall('my inst/1', 'x').path, '/api/i/my%20inst%2F1/api/v3/tag');
});
