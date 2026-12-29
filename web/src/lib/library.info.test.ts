import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultInfo, infoKey, infoLines, infoOptions, storedInfo } from './columns.ts';
import { libraryItems } from './library.ts';
import { dateText, sizeText } from './format.ts';

const ctx = { profiles: new Map([[3, 'HD-1080p']]), tags: new Map([[7, 'kids']]) };

const show = libraryItems('sonarr', [{
  id: 1, title: 'Show', year: 2010, status: 'continuing', monitored: true, added: '2022-02-02T00:00:00Z', qualityProfileId: 3, tags: [7], network: 'HBO', path: '/tv/Show',
  nextAiring: '2022-03-01T00:00:00Z', previousAiring: '2022-01-01T00:00:00Z', statistics: { sizeOnDisk: 2048, episodeCount: 10, episodeFileCount: 8, seasonCount: 3 },
}] as never)[0];

const film = libraryItems('radarr', [{
  id: 2, title: 'Film', year: 2015, status: 'released', monitored: true, added: '', qualityProfileId: 3, tags: [], studio: 'A24', hasFile: true, sizeOnDisk: 100,
  inCinemas: '2015-01-01T00:00:00Z', ratings: { tmdb: { value: 7.4 }, imdb: { value: 8.26 } },
}] as never)[0];

test('infoOptions for Sonarr', () => {
  assert.deepEqual(infoOptions('sonarr'), [
    { key: 'title', label: 'Title' }, { key: 'monitored', label: 'Monitored/Status' }, { key: 'year', label: 'Year' }, { key: 'network', label: 'Network' }, { key: 'profile', label: 'Quality Profile' }, { key: 'next', label: 'Next Airing' },
    { key: 'previous', label: 'Previous Airing' }, { key: 'added', label: 'Added' }, { key: 'seasons', label: 'Seasons' }, { key: 'path', label: 'Path' },
    { key: 'size', label: 'Size' }, { key: 'tags', label: 'Tags' }, { key: 'progress', label: 'Detailed Progress Bar' },
  ]);
});

test('infoOptions for Radarr', () => {
  assert.deepEqual(infoOptions('radarr'), [
    { key: 'title', label: 'Title' }, { key: 'monitored', label: 'Monitored/Status' }, { key: 'year', label: 'Year' }, { key: 'studio', label: 'Studio' }, { key: 'profile', label: 'Quality Profile' }, { key: 'inCinemas', label: 'Cinema Release Date' },
    { key: 'digital', label: 'Digital Release Date' }, { key: 'physical', label: 'Physical Release Date' }, { key: 'tmdb', label: 'TMDb Rating' }, { key: 'imdb', label: 'IMDb Rating' },
    { key: 'tomato', label: 'Tomato Rating' }, { key: 'trakt', label: 'Trakt Rating' }, { key: 'tags', label: 'Tags' }, { key: 'progress', label: 'Detailed Progress Bar' },
  ]);
});

test('defaults and storage key', () => {
  assert.deepEqual(defaultInfo('sonarr'), ['monitored', 'profile', 'next']);
  assert.deepEqual(defaultInfo('radarr'), ['monitored', 'profile']);
  assert.equal(infoKey('sonarr'), 'arrhub.library.info.sonarr');
  assert.equal(infoKey('radarr'), 'arrhub.library.info.radarr');
});

test('storedInfo reads valid lists and keeps an empty list', () => {
  assert.deepEqual(storedInfo('sonarr', JSON.stringify(['size', 'year'])), ['size', 'year']);
  assert.deepEqual(storedInfo('sonarr', '[]'), []);
});

test('storedInfo drops unknown and duplicate keys', () => {
  assert.deepEqual(storedInfo('radarr', JSON.stringify(['year', 'network', 'year', 'tmdb'])), ['year', 'tmdb']);
  assert.deepEqual(storedInfo('radarr', JSON.stringify(['nope'])), []);
});

test('storedInfo falls back to the default for bad input', () => {
  for (const raw of [null, 'x', '{}', '5', '"year"', 'null']) assert.deepEqual(storedInfo('sonarr', raw), defaultInfo('sonarr'), String(raw));
});

test('infoLines for Sonarr', () => {
  assert.deepEqual(infoLines('sonarr', ['year', 'network', 'profile', 'seasons', 'size', 'tags', 'path'], show, ctx), ['2010', 'HBO', 'HD-1080p', '3', sizeText(2048), 'kids', '/tv/Show']);
  assert.deepEqual(infoLines('sonarr', ['next', 'previous', 'added'], show, ctx), [dateText('2022-03-01T00:00:00Z'), dateText('2022-01-01T00:00:00Z'), dateText('2022-02-02T00:00:00Z')]);
});

test('infoLines for Radarr', () => {
  assert.deepEqual(infoLines('radarr', ['year', 'studio', 'inCinemas', 'tmdb', 'imdb'], film, ctx), ['2015', 'A24', dateText('2015-01-01T00:00:00Z'), '74%', '8.3']);
});

test('infoLines skips progress, empty texts and foreign keys', () => {
  assert.deepEqual(infoLines('sonarr', ['progress', 'year'], show, ctx), ['2010']);
  assert.deepEqual(infoLines('radarr', ['digital', 'physical', 'tomato', 'trakt', 'tags', 'year'], film, ctx), ['2015']);
  assert.deepEqual(infoLines('radarr', ['network', 'seasons', 'year'], film, ctx), ['2015']);
  assert.deepEqual(infoLines('sonarr', ['studio', 'tmdb'], show, ctx), []);
  assert.deepEqual(infoLines('sonarr', [], show, ctx), []);
});

test('infoLines keeps the order of the keys', () => {
  assert.deepEqual(infoLines('sonarr', ['network', 'year'], show, ctx), ['HBO', '2010']);
});
