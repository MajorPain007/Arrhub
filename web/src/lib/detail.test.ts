import { test } from 'node:test';
import assert from 'node:assert/strict';
import { awaitCommand, commandStatusUrl, coverUrl, deleteCall, detailUrls, episodeStatus, groupSeasons, monitorEpisodes, monitorItem, monitorSeason, refreshCommand, searchCommand, seasonLabel, type Episode } from './detail.ts';

test('search commands carry the ids the apps expect', () => {
  const cmd = (body: unknown) => ({ method: 'POST', path: '/api/i/s/api/v3/command', body });
  assert.deepEqual(searchCommand('sonarr', 's', 7, { kind: 'series' }), cmd({ name: 'SeriesSearch', seriesId: 7 }));
  assert.deepEqual(searchCommand('sonarr', 's', 7, { kind: 'season', season: 3 }), cmd({ name: 'SeasonSearch', seriesId: 7, seasonNumber: 3 }));
  assert.deepEqual(searchCommand('sonarr', 's', 7, { kind: 'season', season: 0 }), cmd({ name: 'SeasonSearch', seriesId: 7, seasonNumber: 0 }));
  assert.deepEqual(searchCommand('sonarr', 's', 7, { kind: 'episode', id: 99 }), cmd({ name: 'EpisodeSearch', episodeIds: [99] }));
  assert.deepEqual(searchCommand('radarr', 's', 5, { kind: 'movie' }), cmd({ name: 'MoviesSearch', movieIds: [5] }));
});

test('Refresh & Scan asks the app to refresh the series or movie, which also scans the disk', () => {
  assert.deepEqual(refreshCommand('sonarr', 's', 7), { method: 'POST', path: '/api/i/s/api/v3/command', body: { name: 'RefreshSeries', seriesId: 7 } });
  assert.deepEqual(refreshCommand('radarr', 's', 5), { method: 'POST', path: '/api/i/s/api/v3/command', body: { name: 'RefreshMovie', movieIds: [5] } });
});

test('monitoring a series or movie puts the whole object with the new flag', () => {
  const series = { id: 7, title: 'X', monitored: true, seasons: [{ seasonNumber: 1, monitored: true }] };
  assert.deepEqual(monitorItem('sonarr', 's', series, false), { method: 'PUT', path: '/api/i/s/api/v3/series/7', body: { ...series, monitored: false } });
  const movie = { id: 5, title: 'M', monitored: false };
  assert.deepEqual(monitorItem('radarr', 's', movie, true), { method: 'PUT', path: '/api/i/s/api/v3/movie/5', body: { ...movie, monitored: true } });
  assert.equal(series.monitored, true);
});

test('monitoring a season changes only that season inside the series object', () => {
  const series = { id: 7, monitored: true, seasons: [{ seasonNumber: 0, monitored: false }, { seasonNumber: 1, monitored: true }, { seasonNumber: 2, monitored: true }] };
  const call = monitorSeason('s', series, 2, false);
  assert.equal(call.method, 'PUT');
  assert.equal(call.path, '/api/i/s/api/v3/series/7');
  assert.deepEqual((call.body as typeof series).seasons, [{ seasonNumber: 0, monitored: false }, { seasonNumber: 1, monitored: true }, { seasonNumber: 2, monitored: false }]);
  assert.equal(series.seasons[2].monitored, true);
});

test('monitoring episodes uses the episode/monitor endpoint', () => {
  assert.deepEqual(monitorEpisodes('s', [4, 5], true), { method: 'PUT', path: '/api/i/s/api/v3/episode/monitor', body: { episodeIds: [4, 5], monitored: true } });
});

test('urls of the detail page and covers go through the proxy of the instance', () => {
  assert.deepEqual(detailUrls('sonarr', 'a b', 7), { item: '/api/i/a%20b/api/v3/series/7', episodes: '/api/i/a%20b/api/v3/episode?seriesId=7&includeEpisodeFile=true' });
  assert.deepEqual(detailUrls('radarr', 'r', 5), { item: '/api/i/r/api/v3/movie/5', episodes: '' });
  assert.equal(commandStatusUrl('a b', 12), '/api/i/a%20b/api/v3/command/12');
  assert.equal(coverUrl('r', 5, 'fanart-1280.jpg'), '/api/i/r/MediaCover/5/fanart-1280.jpg');
});

const ep = (o: Partial<Episode>): Episode => ({ id: 1, seasonNumber: 1, episodeNumber: 1, title: 'T', airDateUtc: '2020-01-01T00:00:00Z', hasFile: false, monitored: true, ...o });
const now = new Date('2026-11-21T12:00:00Z');

test('episode status: file quality, missing, unaired or unmonitored', () => {
  assert.equal(episodeStatus(ep({ hasFile: true, episodeFile: { quality: { quality: { name: 'WEBDL-1080p' } } } }), now), 'WEBDL-1080p');
  assert.equal(episodeStatus(ep({ hasFile: true }), now), 'File');
  assert.equal(episodeStatus(ep({}), now), 'Missing');
  assert.equal(episodeStatus(ep({ airDateUtc: '2027-01-01T00:00:00Z' }), now), 'Unaired');
  assert.equal(episodeStatus(ep({ airDateUtc: undefined }), now), 'Unaired');
  assert.equal(episodeStatus(ep({ monitored: false }), now), 'Unmonitored');
  assert.equal(episodeStatus(ep({ monitored: false, hasFile: true, episodeFile: { quality: { quality: { name: 'HDTV-720p' } } } }), now), 'HDTV-720p');
});

test('seasons come newest first with their episodes in order, Specials last', () => {
  const seasons = [
    { seasonNumber: 0, monitored: false, statistics: { episodeFileCount: 0, totalEpisodeCount: 2 } },
    { seasonNumber: 1, monitored: true, statistics: { episodeFileCount: 1, totalEpisodeCount: 2 } },
    { seasonNumber: 2, monitored: true },
  ];
  const episodes = [ep({ id: 3, seasonNumber: 1, episodeNumber: 2 }), ep({ id: 1, seasonNumber: 1, episodeNumber: 1 }), ep({ id: 9, seasonNumber: 0, episodeNumber: 1 })];
  const groups = groupSeasons(seasons, episodes);
  assert.deepEqual(groups.map((g) => g.number), [2, 1, 0]);
  assert.deepEqual(groups[1].episodes.map((e) => e.id), [1, 3]);
  assert.deepEqual(groups[0].episodes, []);
  assert.equal(groups[1].summary, '1/2 episodes');
  assert.equal(groups[0].summary, '0/0 episodes');
  assert.equal(seasonLabel(0), 'Specials');
  assert.equal(seasonLabel(4), 'Season 4');
});

test('a command is followed until it completes', async () => {
  const states = ['queued', 'started', 'completed'];
  let calls = 0;
  const result = await awaitCommand(async () => ({ status: states[calls++] }), 0, 10);
  assert.deepEqual(result, { state: 'completed', message: '' });
  assert.equal(calls, 3);
});

test('a failed, aborted or cancelled command reports its message', async () => {
  for (const status of ['failed', 'aborted', 'cancelled', 'orphaned']) {
    assert.deepEqual(await awaitCommand(async () => ({ status, message: 'Nope' }), 0, 3), { state: 'failed', message: 'Nope' }, status);
  }
  assert.deepEqual(await awaitCommand(async () => ({ status: 'failed' }), 0, 3), { state: 'failed', message: 'The command failed' });
});

test('a command that never ends is given up on after the tries', async () => {
  let calls = 0;
  assert.deepEqual(await awaitCommand(async () => (calls++, { status: 'started' }), 0, 4), { state: 'running', message: '' });
  assert.equal(calls, 4);
});

test('a lookup error while following ends the wait with its message', async () => {
  assert.deepEqual(await awaitCommand(async () => Promise.reject(new Error('boom')), 0, 3), { state: 'failed', message: 'boom' });
});

test('deleting sends DELETE with both flags explicitly', () => {
  assert.deepEqual(deleteCall('sonarr', 'sonarr-4k', 7, false, false), { method: 'DELETE', path: '/api/i/sonarr-4k/api/v3/series/7?deleteFiles=false&addImportListExclusion=false' });
  assert.deepEqual(deleteCall('radarr', 'radarr', 3, true, true), { method: 'DELETE', path: '/api/i/radarr/api/v3/movie/3?deleteFiles=true&addImportListExclusion=true' });
});
