import { test } from 'node:test';
import assert from 'node:assert/strict';
import { downloadLabel, downloadsOf, linksOf, movieDownload, movieRatings, runtimeText, seriesRating, stateText, yearSpan } from './facts.ts';
import { useLang } from './i18n.ts';
import { germanApps } from '../lang/apps.sample.ts';

test('runtime shows minutes below an hour and hours with minutes above', () => {
  assert.equal(runtimeText(undefined), '');
  assert.equal(runtimeText(0), '');
  assert.equal(runtimeText(1), '1 Minute');
  assert.equal(runtimeText(24), '24 Minutes');
  assert.equal(runtimeText(59), '59 Minutes');
  assert.equal(runtimeText(60), '1h 0m');
  assert.equal(runtimeText(148), '2h 28m');
});

test('the series rating is a rounded percentage and empty without a value', () => {
  assert.equal(seriesRating({ value: 8.6 }), '86%');
  assert.equal(seriesRating({ value: 8.65 }), '87%');
  assert.equal(seriesRating(undefined), '');
  assert.equal(seriesRating({ value: 0 }), '');
  assert.equal(seriesRating({}), '');
});

test('the year span is open for running shows and closed for ended ones', () => {
  assert.equal(yearSpan({ year: 1989 }), '1989-');
  assert.equal(yearSpan({ year: 1989, ended: false, lastAired: '1999-05-01T00:00:00Z' }), '1989-');
  assert.equal(yearSpan({ year: 1989, ended: true, lastAired: '1999-05-01T00:00:00Z' }), '1989-1999');
  assert.equal(yearSpan({ year: 1989, ended: true, lastAired: '1989-12-01T00:00:00Z' }), '1989');
  assert.equal(yearSpan({ year: 1989, ended: true }), '1989');
  assert.equal(yearSpan({}), '');
  assert.equal(yearSpan({ year: 0 }), '');
});

test('Sonarr links come in order and only for ids that exist', () => {
  assert.deepEqual(linksOf('sonarr', { tvdbId: 71663, imdbId: 'tt0096697', tvMazeId: 83 }), [
    { name: 'TheTVDB', url: 'https://thetvdb.com/?tab=series&id=71663' },
    { name: 'IMDb', url: 'https://www.imdb.com/title/tt0096697/' },
    { name: 'Trakt', url: 'https://trakt.tv/search/tvdb/71663?id_type=show' },
    { name: 'TVMaze', url: 'https://www.tvmaze.com/shows/83' },
  ]);
  assert.deepEqual(linksOf('sonarr', {}), []);
  assert.deepEqual(linksOf('sonarr', { tvdbId: 0, tvMazeId: 0 }), []);
  assert.deepEqual(linksOf('sonarr', { tvMazeId: 5 }).map((l) => l.name), ['TVMaze']);
});

test('an IMDb id that is not tt and digits is left out', () => {
  for (const imdbId of ['tt1"><script>', 'abc', '', 'tt', 'tt12x', ' tt123']) {
    assert.deepEqual(linksOf('sonarr', { imdbId }), [], imdbId);
    assert.deepEqual(linksOf('radarr', { imdbId }), [], imdbId);
  }
});

test('Radarr links come in order and the trailer and website are checked', () => {
  assert.deepEqual(linksOf('radarr', { tmdbId: 603, imdbId: 'tt0133093', youTubeTrailerId: 'vKQi3bBA1y8', website: 'https://example.com/matrix' }), [
    { name: 'TMDb', url: 'https://www.themoviedb.org/movie/603' },
    { name: 'IMDb', url: 'https://www.imdb.com/title/tt0133093/' },
    { name: 'Trakt', url: 'https://trakt.tv/search/tmdb/603?id_type=movie' },
    { name: 'Trailer', url: 'https://www.youtube.com/watch?v=vKQi3bBA1y8' },
    { name: 'Website', url: 'https://example.com/matrix' },
  ]);
  assert.deepEqual(linksOf('radarr', {}), []);
  assert.deepEqual(linksOf('radarr', { tmdbId: 0 }), []);
});

test('an unsafe trailer id or website is dropped', () => {
  assert.deepEqual(linksOf('radarr', { youTubeTrailerId: 'x"onload=1' }), []);
  assert.deepEqual(linksOf('radarr', { youTubeTrailerId: 'abc' }), []);
  assert.deepEqual(linksOf('radarr', { youTubeTrailerId: 'a'.repeat(21) }), []);
  assert.deepEqual(linksOf('radarr', { website: 'javascript:alert(1)' }), []);
  assert.deepEqual(linksOf('radarr', { website: 'not a url' }), []);
  assert.deepEqual(linksOf('radarr', { website: 'http://example.org' }), [{ name: 'Website', url: 'http://example.org' }]);
});

const q = (o: Partial<{ instance: string; seriesId: number; movieId: number; episodes: string[]; status: string; progress: number }>) => ({ instance: 's', seriesId: 7, episodes: ['S01E01'], status: 'downloading', progress: 0.5, ...o });

test('downloads map each episode code to the queue entry of the same instance and series', () => {
  const map = downloadsOf([q({}), q({ episodes: ['S01E02'], status: 'paused', progress: 0.1 })], 's', 7);
  assert.deepEqual([...map], [['S01E01', { status: 'downloading', progress: 0.5 }], ['S01E02', { status: 'paused', progress: 0.1 }]]);
});

test('downloads ignore other instances, other series and entries without episodes', () => {
  const items = [q({ instance: 'other' }), q({ seriesId: 8, episodes: ['S02E01'] }), q({ episodes: undefined }), q({ seriesId: undefined, episodes: ['S03E01'] })];
  assert.equal(downloadsOf(items, 's', 7).size, 0);
});

test('a season pack covers all its episode codes', () => {
  const map = downloadsOf([q({ episodes: ['S01E01', 'S01E02', 'S01E03'], progress: 0.9 })], 's', 7);
  assert.deepEqual([...map.keys()], ['S01E01', 'S01E02', 'S01E03']);
  assert.equal(map.get('S01E03')?.progress, 0.9);
});

test('the download label follows the status regardless of case', () => {
  assert.equal(downloadLabel({ status: 'paused', progress: 0 }), 'Paused');
  assert.equal(downloadLabel({ status: 'Paused', progress: 0 }), 'Paused');
  assert.equal(downloadLabel({ status: 'queued', progress: 0 }), 'Queued');
  assert.equal(downloadLabel({ status: 'QUEUED', progress: 0 }), 'Queued');
  assert.equal(downloadLabel({ status: 'completed', progress: 100 }), 'Importing');
  assert.equal(downloadLabel({ status: 'downloading', progress: 0.4 }), 'Downloading');
  assert.equal(downloadLabel({ status: 'whatever', progress: 0.4 }), 'Downloading');
});

test('the download label knows pending and warning states', () => {
  assert.equal(downloadLabel({ status: 'delay', progress: 0 }), 'Pending');
  assert.equal(downloadLabel({ status: 'Delay', progress: 0 }), 'Pending');
  assert.equal(downloadLabel({ status: 'DELAY', progress: 0.2 }), 'Pending');
  assert.equal(downloadLabel({ status: 'warning', progress: 0.5 }), 'Warning');
  assert.equal(downloadLabel({ status: 'Warning', progress: 0 }), 'Warning');
  assert.equal(downloadLabel({ status: 'downloadClientUnavailable', progress: 0 }), 'Pending');
  assert.equal(downloadLabel({ status: 'fallback', progress: 0 }), 'Pending');
  assert.equal(downloadLabel({ status: 'completed', progress: 1 }), 'Importing');
});

test('a movie download is found by instance and movie id or is null', () => {
  const items = [q({ movieId: 5, seriesId: undefined, episodes: undefined, status: 'queued', progress: 0 })];
  assert.deepEqual(movieDownload(items, 's', 5), { status: 'queued', progress: 0 });
  assert.equal(movieDownload(items, 's', 6), null);
  assert.equal(movieDownload(items, 'other', 5), null);
  assert.equal(movieDownload([], 's', 5), null);
});

test('movie ratings come in a fixed order with their own formats', () => {
  assert.deepEqual(movieRatings({ trakt: { value: 8.73541, votes: 7 }, imdb: { value: 8.8, votes: 9 }, rottenTomatoes: { value: 87 }, tmdb: { value: 8.372, votes: 5 } }), [
    { name: 'TMDb', text: '84%', votes: 5 },
    { name: 'IMDb', text: '8.8', votes: 9 },
    { name: 'RT', text: '87%' },
    { name: 'Trakt', text: '87%', votes: 7 },
  ]);
});

test('movie ratings without a value, metacritic and no input are left out', () => {
  assert.deepEqual(movieRatings({ tmdb: { value: 0 }, imdb: {}, metacritic: { value: 70 }, trakt: { value: 7, votes: 1 } }), [{ name: 'Trakt', text: '70%', votes: 1 }]);
  assert.deepEqual(movieRatings(undefined), []);
  assert.deepEqual(movieRatings({}), []);
});

test('runtime, download states and app states follow the language, unknown states stay as the app sent them', () => {
  useLang('de', germanApps);
  try {
    assert.equal(runtimeText(1), '1 Minute');
    assert.equal(runtimeText(45), '45 Minuten');
    assert.equal(runtimeText(125), '2 Std. 5 Min.');
    assert.equal(downloadLabel({ status: 'paused', progress: 0 }), 'Pausiert');
    assert.equal(downloadLabel({ status: 'completed', progress: 100 }), 'Importieren');
    assert.equal(downloadLabel({ status: 'whatever', progress: 1 }), 'Wird heruntergeladen');
    assert.equal(stateText('continuing'), 'Fortlaufend');
    assert.equal(stateText('inCinemas'), 'Im Kino');
    assert.equal(stateText('daily'), 'Täglich');
    assert.equal(stateText('weird'), 'weird');
  } finally {
    useLang('en');
  }
  assert.equal(stateText('continuing'), 'Continuing');
});
