import { test } from 'node:test';
import assert from 'node:assert/strict';
import { columnsOf, columnsKey, defaultColumns, storedColumns, toggleColumn, moveColumn, cellText } from './columns.ts';
import { libraryItems } from './library.ts';
import { runtimeText } from './facts.ts';
import { dateText, sizeText } from './format.ts';

const sonarrKeys = 'status title type network profile next previous language added seasons folder episodes count latest year path size genres rating certification groups tags scene monitorNew actions'.split(' ');
const radarrKeys = 'title originalTitle collection studio profile language added year inCinemas digital physical runtime minAvailability path size genres release status tmdb imdb tomato trakt popularity certification groups tags actions'.split(' ');

const ctx = { profiles: new Map([[3, 'HD-1080p']]), tags: new Map([[7, 'kids'], [9, 'anime']]) };

const series = (o: Record<string, unknown> = {}) =>
  libraryItems('sonarr', [
    {
      id: 1, title: 'Show', year: 2010, status: 'continuing', monitored: true, added: '2022-02-02T00:00:00Z', qualityProfileId: 3, tags: [7, 9],
      network: 'HBO', seriesType: 'anime', seasonFolder: true, monitorNewItems: 'all', useSceneNumbering: false, path: '/tv/Show', originalLanguage: { name: 'English' },
      certification: 'TV-MA', genres: ['Drama', 'Crime'], runtime: 45, previousAiring: '2022-01-01T00:00:00Z', nextAiring: '2022-03-01T00:00:00Z',
      seasons: [{ seasonNumber: 0 }, { seasonNumber: 1 }, { seasonNumber: 3 }],
      statistics: { sizeOnDisk: 2048, episodeCount: 10, episodeFileCount: 8, seasonCount: 3, totalEpisodeCount: 12, releaseGroups: ['A', 'B'] },
      ratings: { value: 8.4 }, ...o,
    },
  ] as never)[0];

const movie = (o: Record<string, unknown> = {}) =>
  libraryItems('radarr', [
    {
      id: 2, title: 'Film', year: 2015, status: 'released', monitored: true, added: '2021-05-05T00:00:00Z', qualityProfileId: 3, tags: [9], studio: 'A24',
      hasFile: true, sizeOnDisk: 5 * 2 ** 30, movieFile: { quality: { quality: { name: 'Bluray-1080p' } }, releaseGroup: 'GRP', qualityCutoffNotMet: false },
      originalTitle: 'Le Film', collection: { title: 'Saga' }, inCinemas: '2015-01-01T00:00:00Z', digitalRelease: '2015-03-01T00:00:00Z', physicalRelease: '2015-04-01T00:00:00Z',
      minimumAvailability: 'inCinemas', runtime: 125, genres: ['Action'], certification: 'R', path: '/movies/Film', originalLanguage: { name: 'French' }, popularity: 12.345,
      ratings: { tmdb: { value: 7.4 }, imdb: { value: 8.26 }, rottenTomatoes: { value: 91.4 }, trakt: { value: 7.8 } }, isAvailable: true, ...o,
    },
  ] as never)[0];

test('columnsOf lists Sonarr columns in order with labels', () => {
  const c = columnsOf('sonarr');
  assert.deepEqual(c.map((x) => x.key), sonarrKeys);
  assert.equal(c.find((x) => x.key === 'next')?.label, 'Next Airing');
  assert.equal(c.find((x) => x.key === 'monitorNew')?.label, 'Monitor New Seasons');
  assert.equal(c.find((x) => x.key === 'profile')?.label, 'Quality Profile');
});

test('columnsOf lists Radarr columns in order with labels', () => {
  const c = columnsOf('radarr');
  assert.deepEqual(c.map((x) => x.key), radarrKeys);
  assert.equal(c.find((x) => x.key === 'release')?.label, 'Release Status');
  assert.equal(c.find((x) => x.key === 'tomato')?.label, 'Tomato Rating');
  assert.equal(c.find((x) => x.key === 'groups')?.label, 'Release Group');
});

test('every column is sortable except tags and actions', () => {
  for (const type of ['sonarr', 'radarr'] as const) {
    for (const c of columnsOf(type)) assert.equal(c.sort, c.key !== 'tags' && c.key !== 'actions', `${type}.${c.key}`);
  }
});

test('default columns and storage key', () => {
  assert.deepEqual(defaultColumns('sonarr'), ['status', 'title', 'network', 'profile', 'next', 'seasons', 'episodes', 'size', 'actions']);
  assert.deepEqual(defaultColumns('radarr'), ['title', 'studio', 'profile', 'status', 'size', 'actions']);
  assert.equal(columnsKey('sonarr'), 'arrhub.library.columns.sonarr');
  assert.equal(columnsKey('radarr'), 'arrhub.library.columns.radarr');
});

test('storedColumns keeps a valid list in order', () => {
  assert.deepEqual(storedColumns('sonarr', JSON.stringify(['size', 'title', 'status'])), ['size', 'title', 'status']);
});

test('storedColumns drops unknown and duplicate keys', () => {
  assert.deepEqual(storedColumns('radarr', JSON.stringify(['title', 'nope', 'size', 'title', 'size'])), ['title', 'size']);
  assert.deepEqual(storedColumns('radarr', JSON.stringify(['network', 'title'])), ['title']);
});

test('storedColumns falls back to the defaults for bad input', () => {
  for (const raw of [null, 'not json', '{"a":1}', '"title"', '5', 'null']) {
    assert.deepEqual(storedColumns('sonarr', raw), defaultColumns('sonarr'), String(raw));
  }
});

test('storedColumns always contains title, inserted in front', () => {
  assert.deepEqual(storedColumns('sonarr', JSON.stringify(['size', 'status'])), ['title', 'size', 'status']);
  assert.deepEqual(storedColumns('radarr', '[]'), ['title']);
});

test('toggleColumn removes a present key and appends a missing one', () => {
  assert.deepEqual(toggleColumn('radarr', ['title', 'size', 'status'], 'size'), ['title', 'status']);
  assert.deepEqual(toggleColumn('radarr', ['title', 'size'], 'status'), ['title', 'size', 'status']);
});

test('toggleColumn never removes title and ignores unknown keys', () => {
  assert.deepEqual(toggleColumn('radarr', ['title', 'size'], 'title'), ['title', 'size']);
  assert.deepEqual(toggleColumn('radarr', ['title', 'size'], 'network'), ['title', 'size']);
  assert.deepEqual(toggleColumn('sonarr', ['title'], 'network'), ['title', 'network']);
});

test('toggleColumn does not change its input', () => {
  const keys = ['title', 'size'];
  toggleColumn('radarr', keys, 'size');
  toggleColumn('radarr', keys, 'status');
  assert.deepEqual(keys, ['title', 'size']);
});

test('moveColumn swaps with the neighbour', () => {
  assert.deepEqual(moveColumn(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c']);
  assert.deepEqual(moveColumn(['a', 'b', 'c'], 'b', 1), ['a', 'c', 'b']);
});

test('moveColumn keeps the list at the ends and for unknown keys', () => {
  assert.deepEqual(moveColumn(['a', 'b'], 'a', -1), ['a', 'b']);
  assert.deepEqual(moveColumn(['a', 'b'], 'b', 1), ['a', 'b']);
  assert.deepEqual(moveColumn(['a', 'b'], 'z', 1), ['a', 'b']);
  assert.deepEqual(moveColumn([], 'a', 1), []);
});

test('moveColumn does not change its input', () => {
  const keys = ['a', 'b', 'c'];
  const out = moveColumn(keys, 'b', 1);
  assert.deepEqual(keys, ['a', 'b', 'c']);
  assert.notEqual(out, keys);
});

test('libraryItems carries the new Sonarr fields', () => {
  const s = series();
  assert.equal(s.path, '/tv/Show');
  assert.equal(s.language, 'English');
  assert.equal(s.certification, 'TV-MA');
  assert.equal(s.genres, 'Drama, Crime');
  assert.equal(s.runtime, 45);
  assert.equal(s.previous, '2022-01-01T00:00:00Z');
  assert.equal(s.seriesType, 'anime');
  assert.equal(s.seasonFolder, true);
  assert.equal(s.monitorNew, 'all');
  assert.equal(s.scene, false);
  assert.equal(s.latestSeason, 3);
  assert.equal(s.total, 12);
  assert.equal(s.rating, 8.4);
  assert.equal(s.groups, 'A, B');
});

test('libraryItems fills missing Sonarr fields with empty values', () => {
  const [s] = libraryItems('sonarr', [{ id: 1, title: 'X', year: 0, status: 'ended', monitored: true, added: '', qualityProfileId: 1, tags: [], statistics: { episodeCount: 5 } }] as never);
  assert.equal(s.path, '');
  assert.equal(s.language, '');
  assert.equal(s.genres, '');
  assert.equal(s.latestSeason, 0);
  assert.equal(s.total, 5);
  assert.equal(s.rating, 0);
  assert.equal(s.groups, '');
  assert.equal(s.seasonFolder, false);
  assert.equal(s.scene, false);
  assert.equal(series({ seasons: [{ seasonNumber: 0 }] }).latestSeason, 0);
});

test('libraryItems carries the new Radarr fields', () => {
  const m = movie();
  assert.equal(m.collection, 'Saga');
  assert.equal(m.inCinemas, '2015-01-01T00:00:00Z');
  assert.equal(m.digital, '2015-03-01T00:00:00Z');
  assert.equal(m.physical, '2015-04-01T00:00:00Z');
  assert.equal(m.minAvailability, 'inCinemas');
  assert.equal(m.originalTitle, 'Le Film');
  assert.equal(m.popularity, 12.345);
  assert.equal(m.tmdb, 7.4);
  assert.equal(m.imdb, 8.26);
  assert.equal(m.tomato, 91.4);
  assert.equal(m.trakt, 7.8);
  assert.equal(m.groups, 'GRP');
  assert.equal(m.cutoffUnmet, false);
  assert.equal(m.available, true);
  assert.equal(movie({ movieFile: { qualityCutoffNotMet: true } }).cutoffUnmet, true);
});

test('libraryItems fills missing Radarr fields with empty values', () => {
  const [m] = libraryItems('radarr', [{ id: 1, title: 'X', year: 0, status: 'announced', monitored: true, added: '', qualityProfileId: 1, tags: [] }] as never);
  assert.equal(m.collection, '');
  assert.equal(m.inCinemas, '');
  assert.equal(m.digital, '');
  assert.equal(m.physical, '');
  assert.equal(m.tmdb, 0);
  assert.equal(m.tomato, 0);
  assert.equal(m.groups, '');
  assert.equal(m.cutoffUnmet, false);
  assert.equal(m.available, false);
});

test('cellText for Sonarr columns', () => {
  const s = series();
  const t = (k: string, i = s, c: Parameters<typeof cellText>[3] = ctx) => cellText('sonarr', k, i, c);
  assert.equal(t('title'), 'Show');
  assert.equal(t('status'), 'Continuing');
  assert.equal(t('type'), 'Anime');
  assert.equal(t('network'), 'HBO');
  assert.equal(t('profile'), 'HD-1080p');
  assert.equal(t('profile', series({ qualityProfileId: 99 })), '');
  assert.equal(t('tags'), 'kids, anime');
  assert.equal(t('tags', series({ tags: [7, 55] })), 'kids, 55');
  assert.equal(t('seasons'), '3');
  assert.equal(t('seasons', series({ statistics: {} })), '');
  assert.equal(t('folder'), 'Yes');
  assert.equal(t('folder', series({ seasonFolder: false })), 'No');
  assert.equal(t('scene'), 'No');
  assert.equal(t('scene', series({ useSceneNumbering: true })), 'Yes');
  assert.equal(t('count'), '12');
  assert.equal(t('latest'), '3');
  assert.equal(t('latest', series({ seasons: [] })), '');
  assert.equal(t('year'), '2010');
  assert.equal(t('year', series({ year: 0 })), '');
  assert.equal(t('path'), '/tv/Show');
  assert.equal(t('language'), 'English');
  assert.equal(t('certification'), 'TV-MA');
  assert.equal(t('genres'), 'Drama, Crime');
  assert.equal(t('groups'), 'A, B');
  assert.equal(t('size'), sizeText(2048));
  assert.equal(t('size', series({ statistics: { episodeCount: 1 } })), '0 B');
  assert.equal(t('actions'), '');
});

test('cellText formats dates, ratings and raw values for Sonarr', () => {
  const s = series();
  const t = (k: string, i = s) => cellText('sonarr', k, i, ctx);
  assert.equal(t('added'), dateText('2022-02-02T00:00:00Z'));
  assert.equal(t('next'), dateText('2022-03-01T00:00:00Z'));
  assert.equal(t('previous'), dateText('2022-01-01T00:00:00Z'));
  assert.equal(t('next', series({ nextAiring: undefined })), '');
  assert.equal(t('added', series({ added: '' })), '');
  assert.equal(t('rating'), '84%');
  assert.equal(t('rating', series({ ratings: undefined })), '');
  assert.equal(t('monitorNew'), 'All');
  assert.equal(t('monitorNew', series({ monitorNewItems: 'none' })), 'None');
  assert.equal(t('monitorNew', series({ monitorNewItems: 'weird' })), 'weird');
});

test('cellText episodes shows files, queue and total', () => {
  const s = series();
  assert.equal(cellText('sonarr', 'episodes', s, ctx), '8/10');
  const down = new Map([[1, { queued: 1, status: 'downloading' }]]);
  assert.equal(cellText('sonarr', 'episodes', s, { ...ctx, downloads: down }), '8 + 1 / 10');
  assert.equal(cellText('sonarr', 'episodes', s, { ...ctx, downloads: new Map([[99, { queued: 4, status: 'queued' }]]) }), '8/10');
});

test('cellText for Radarr columns', () => {
  const m = movie();
  const t = (k: string, i = m, c: Parameters<typeof cellText>[3] = ctx) => cellText('radarr', k, i, c);
  assert.equal(t('title'), 'Film');
  assert.equal(t('originalTitle'), 'Le Film');
  assert.equal(t('collection'), 'Saga');
  assert.equal(t('studio'), 'A24');
  assert.equal(t('release'), 'Released');
  assert.equal(t('status'), 'Bluray-1080p');
  assert.equal(t('status', movie({ hasFile: false, sizeOnDisk: 0, movieFile: undefined })), 'Missing');
  assert.equal(t('minAvailability'), 'In Cinemas');
  assert.equal(t('minAvailability', movie({ minimumAvailability: 'announced' })), 'Announced');
  assert.equal(t('minAvailability', movie({ minimumAvailability: 'released' })), 'Released');
  assert.equal(t('runtime'), runtimeText(125));
  assert.equal(t('inCinemas'), dateText('2015-01-01T00:00:00Z'));
  assert.equal(t('digital'), dateText('2015-03-01T00:00:00Z'));
  assert.equal(t('physical'), dateText('2015-04-01T00:00:00Z'));
  assert.equal(t('physical', movie({ physicalRelease: undefined })), '');
  assert.equal(t('size'), sizeText(5 * 2 ** 30));
  assert.equal(t('tmdb'), '74%');
  assert.equal(t('trakt'), '78%');
  assert.equal(t('imdb'), '8.3');
  assert.equal(t('tomato'), '91%');
  assert.equal(t('popularity'), '12.3');
  assert.equal(t('groups'), 'GRP');
  assert.equal(t('tmdb', movie({ ratings: undefined })), '');
  assert.equal(t('imdb', movie({ ratings: undefined })), '');
  assert.equal(t('tomato', movie({ ratings: undefined })), '');
  assert.equal(t('popularity', movie({ popularity: undefined })), '');
  assert.equal(t('actions'), '');
});

test('cellText Radarr status shows the download', () => {
  const m = movie({ hasFile: false, sizeOnDisk: 0, movieFile: undefined });
  const c = (status: string) => ({ ...ctx, downloads: new Map([[2, { queued: 1, status }]]) });
  assert.equal(cellText('radarr', 'status', m, c('downloading')), 'Downloading');
  assert.equal(cellText('radarr', 'status', m, c('queued')), 'Queued');
  assert.equal(cellText('radarr', 'status', m, ctx), 'Missing');
});

test('cellText Radarr status says Unreleased for a missing film that is not out yet', () => {
  const c = { profiles: new Map(), tags: new Map() };
  assert.equal(cellText('radarr', 'status', movie({ hasFile: false, status: 'announced', movieFile: undefined }), c), 'Unreleased');
  assert.equal(cellText('radarr', 'status', movie({ hasFile: false, status: 'released', movieFile: undefined }), c), 'Missing');
});
