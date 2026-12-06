import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Result } from './add.ts';
import { applyDefaults, canImport, doubled, folderTerm, importCall, importRow, importUrls, unmappedOf, type ImportDefaults, type ImportRow, type RootFolderRecord } from './libimport.ts';

const defaults: ImportDefaults = { monitor: 'all', profile: 4, seriesType: 'standard', seasonFolder: true, availability: 'released' };

const result = (key: string, id = 0, raw: Record<string, unknown> = {}): Result => ({ key, title: 'T' + key, year: 2000, overview: '', id, raw: { title: 'T' + key, ...raw }, network: '', seasons: 0, rating: 0, poster: '' });

const row = (name: string, choice: Result | null, over: Partial<ImportRow> = {}): ImportRow => ({
  path: '/tv/' + name, name, term: name, matches: choice ? [choice] : [], choice, selected: choice !== null && choice.id === 0, ...defaults, ...over,
});

test('urls point at the root folders, profiles, lookup and import endpoints', () => {
  assert.deepEqual(importUrls('sonarr', 'sonarr-4k'), {
    rootFolders: '/api/i/sonarr-4k/api/v3/rootfolder', profiles: '/api/i/sonarr-4k/api/v3/qualityprofile',
    lookup: '/api/i/sonarr-4k/api/v3/series/lookup?term=', create: '/api/i/sonarr-4k/api/v3/series/import',
  });
  const r = importUrls('radarr', 'my inst');
  assert.equal(r.lookup, '/api/i/my%20inst/api/v3/movie/lookup?term=');
  assert.equal(r.create, '/api/i/my%20inst/api/v3/movie/import');
  assert.equal(r.rootFolders, '/api/i/my%20inst/api/v3/rootfolder');
  assert.equal(r.profiles, '/api/i/my%20inst/api/v3/qualityprofile');
});

test('unmapped folders of a root folder are sorted naturally by name', () => {
  const roots: RootFolderRecord[] = [
    { id: 1, path: '/tv', unmappedFolders: [{ name: 'Show 10', path: '/tv/Show 10' }, { name: 'show 2', path: '/tv/show 2' }, { name: 'Show 1', path: '/tv/Show 1' }] },
    { id: 2, path: '/other', unmappedFolders: [{ name: 'x', path: '/other/x' }] },
  ];
  assert.deepEqual(unmappedOf(roots, '/tv').map((u) => u.name), ['Show 1', 'show 2', 'Show 10']);
  assert.deepEqual(unmappedOf(roots, '/other').map((u) => u.name), ['x']);
});

test('sorting does not change the input', () => {
  const list = [{ name: 'b', path: '/tv/b' }, { name: 'a', path: '/tv/a' }];
  const roots: RootFolderRecord[] = [{ id: 1, path: '/tv', unmappedFolders: list }];
  unmappedOf(roots, '/tv');
  assert.deepEqual(list.map((u) => u.name), ['b', 'a']);
});

test('an unknown path or a missing field gives no folders', () => {
  assert.deepEqual(unmappedOf([], '/tv'), []);
  assert.deepEqual(unmappedOf([{ id: 1, path: '/tv' }], '/tv'), []);
  assert.deepEqual(unmappedOf([{ id: 1, path: '/tv', unmappedFolders: [{ name: 'a', path: '/tv/a' }] }], '/movies'), []);
  assert.deepEqual(unmappedOf([{ id: 1, path: '/tv', unmappedFolders: [{ name: 'a', path: '/tv/a' }] }], '/tv/'), []);
});

test('folder names become search terms', () => {
  assert.equal(folderTerm('zz.unknown_thing'), 'zz unknown thing');
  assert.equal(folderTerm('The Matrix (1999)'), 'The Matrix 1999');
  assert.equal(folderTerm('Show [1080p] Name'), 'Show Name');
  assert.equal(folderTerm('  a..b__c  '), 'a b c');
  assert.equal(folderTerm('[Group] Show.Name.[x264] (2020)'), 'Show Name 2020');
  assert.equal(folderTerm('Plain'), 'Plain');
  assert.equal(folderTerm(''), '');
  assert.equal(folderTerm('[only]'), '');
});

test('a row takes the first match and is selected only when it is new', () => {
  const fresh = importRow({ name: 'Show.One', path: '/tv/Show.One' }, [result('1'), result('2')], defaults);
  assert.equal(fresh.path, '/tv/Show.One');
  assert.equal(fresh.name, 'Show.One');
  assert.equal(fresh.term, 'Show One');
  assert.equal(fresh.choice?.key, '1');
  assert.equal(fresh.selected, true);
  assert.equal(fresh.matches.length, 2);
  assert.deepEqual([fresh.monitor, fresh.profile, fresh.seriesType, fresh.seasonFolder, fresh.availability], ['all', 4, 'standard', true, 'released']);
});

test('a folder whose first match exists already is not selected', () => {
  const r = importRow({ name: 'Known', path: '/tv/Known' }, [result('1', 5), result('2')], defaults);
  assert.equal(r.choice?.key, '1');
  assert.equal(r.selected, false);
});

test('a folder without matches has no choice and is not selected', () => {
  const r = importRow({ name: 'zz', path: '/tv/zz' }, [], defaults);
  assert.equal(r.choice, null);
  assert.equal(r.selected, false);
  assert.deepEqual(r.matches, []);
});

test('only a new choice can be imported', () => {
  assert.equal(canImport(row('a', result('1'))), true);
  assert.equal(canImport(row('a', result('1', 9))), false);
  assert.equal(canImport(row('a', null)), false);
});

test('defaults are applied to every row without touching the input', () => {
  const rows = [row('a', result('1')), row('b', null, { selected: false })];
  const next = applyDefaults(rows, { monitor: 'none', profile: 9, seriesType: 'anime', seasonFolder: false, availability: 'announced' });
  for (const r of next) assert.deepEqual([r.monitor, r.profile, r.seriesType, r.seasonFolder, r.availability], ['none', 9, 'anime', false, 'announced']);
  assert.deepEqual(next.map((r) => [r.path, r.name, r.selected, r.choice?.key]), [['/tv/a', 'a', true, '1'], ['/tv/b', 'b', false, undefined]]);
  assert.equal(rows[0].monitor, 'all');
  assert.equal(rows[0].profile, 4);
  assert.notEqual(next[0], rows[0]);
  assert.equal(next.length, 2);
});

test('the series import body has the chosen values per row and never searches', () => {
  const a = row('A', result('1', 0, { tvdbId: 1, path: '/x', added: 'y', id: 0, seasons: [{ seasonNumber: 1 }] }), { monitor: 'future', profile: 7, seriesType: 'anime', seasonFolder: false });
  const b = row('B', result('2', 0, { tvdbId: 2 }), { monitor: 'none' });
  const c = importCall('sonarr', 'sonarr', [a, b], '/tv');
  assert.equal(c.method, 'POST');
  assert.equal(c.path, '/api/i/sonarr/api/v3/series/import');
  assert.deepEqual(c.body, [
    {
      title: 'T1', tvdbId: 1, seasons: [{ seasonNumber: 1 }], path: '/tv/A', rootFolderPath: '/tv', qualityProfileId: 7, monitored: true, seriesType: 'anime', seasonFolder: false,
      addOptions: { monitor: 'future', searchForMissingEpisodes: false, searchForCutoffUnmetEpisodes: false },
    },
    {
      title: 'T2', tvdbId: 2, path: '/tv/B', rootFolderPath: '/tv', qualityProfileId: 4, monitored: false, seriesType: 'standard', seasonFolder: true,
      addOptions: { monitor: 'none', searchForMissingEpisodes: false, searchForCutoffUnmetEpisodes: false },
    },
  ]);
});

test('the movie import body has the availability and never searches', () => {
  const a = row('M', result('1', 0, { tmdbId: 1, path: '/x', added: 'y', id: 0 }), { monitor: 'movieAndCollection', availability: 'inCinemas' });
  const b = row('N', result('2', 0, { tmdbId: 2 }), { monitor: 'none' });
  const c = importCall('radarr', 'radarr', [a, b], '/movies');
  assert.equal(c.path, '/api/i/radarr/api/v3/movie/import');
  assert.deepEqual(c.body, [
    { title: 'T1', tmdbId: 1, path: '/tv/M', rootFolderPath: '/movies', qualityProfileId: 4, monitored: true, minimumAvailability: 'inCinemas', addOptions: { monitor: 'movieAndCollection', searchForMovie: false } },
    { title: 'T2', tmdbId: 2, path: '/tv/N', rootFolderPath: '/movies', qualityProfileId: 4, monitored: false, minimumAvailability: 'released', addOptions: { monitor: 'none', searchForMovie: false } },
  ]);
});

test('unselected and existing rows are left out and the order is kept', () => {
  const rows = [
    row('A', result('1')),
    row('B', result('2'), { selected: false }),
    row('C', result('3', 8), { selected: true }),
    row('D', null, { selected: true }),
    row('E', result('5')),
  ];
  const body = importCall('sonarr', 's', rows, '/tv').body as { path: string }[];
  assert.deepEqual(body.map((b) => b.path), ['/tv/A', '/tv/E']);
});

test('the rows are not changed by building the call', () => {
  const rows = [row('A', result('1', 0, { path: '/x', added: 'y', id: 0 }))];
  const before = JSON.stringify(rows);
  importCall('sonarr', 's', rows, '/tv');
  assert.equal(JSON.stringify(rows), before);
});

test('importing nothing throws', () => {
  assert.throws(() => importCall('sonarr', 's', [], '/tv'), { message: 'Nothing to import' });
  assert.throws(() => importCall('radarr', 'r', [row('A', result('1'), { selected: false }), row('B', null)], '/m'), { message: 'Nothing to import' });
  assert.throws(() => importCall('radarr', 'r', [row('A', result('1', 3), { selected: true })], '/m'), { message: 'Nothing to import' });
});

test('doubled names the selected rows that share their match with another selected row', () => {
  const a = result('1');
  const rows = [row('A', a), row('B', a), row('C', result('2')), row('D', a, { selected: false }), row('E', result('3', 9))];
  assert.deepEqual([...doubled(rows)].sort(), ['/tv/A', '/tv/B']);
  assert.equal(doubled([row('A', a), row('B', result('2'))]).size, 0);
  assert.equal(doubled([row('A', null), row('B', null)]).size, 0);
});
