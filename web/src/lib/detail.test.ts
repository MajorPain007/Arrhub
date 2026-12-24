import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as detailModule from './detail.ts';
import { awaitCommand, commandStatusUrl, coverUrl, deleteCall, deleteDefaults, detailUrls, editCall, editDefaults, editForm, episodeHistoryUrl, episodeMarker, episodeState, groupSeasons, historyRows, historyUrl, markFailedCall, mediaSummary, monitorEpisodes, monitorItem, monitorSeason, neighbours, pathChanged, refreshCommand, searchCommand, seasonLabel, type Episode } from './detail.ts';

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

test('unmonitoring episodes sends monitored false', () => {
  assert.deepEqual(monitorEpisodes('s', [4], false).body, { episodeIds: [4], monitored: false });
});

test('urls of the detail page and covers go through the proxy of the instance', () => {
  assert.deepEqual(detailUrls('sonarr', 'a b', 7), { item: '/api/i/a%20b/api/v3/series/7', episodes: '/api/i/a%20b/api/v3/episode?seriesId=7&includeEpisodeFile=true' });
  assert.deepEqual(detailUrls('radarr', 'r', 5), { item: '/api/i/r/api/v3/movie/5', episodes: '' });
  assert.equal(commandStatusUrl('a b', 12), '/api/i/a%20b/api/v3/command/12');
  assert.equal(coverUrl('r', 5, 'fanart-1280.jpg'), '/api/i/r/MediaCover/5/fanart-1280.jpg');
});

const ep = (o: Partial<Episode>): Episode => ({ id: 1, seasonNumber: 1, episodeNumber: 1, title: 'T', airDateUtc: '2020-01-01T00:00:00Z', hasFile: false, monitored: true, ...o });
const now = new Date('2026-11-21T12:00:00Z');

test('a file wins over everything and shows its quality', () => {
  const dl = { status: 'downloading', progress: 0.5 };
  assert.deepEqual(episodeState(ep({ hasFile: true, episodeFile: { quality: { quality: { name: 'WEBDL-1080p' } } } }), now), { kind: 'downloaded', label: 'WEBDL-1080p' });
  assert.deepEqual(episodeState(ep({ hasFile: true }), now, dl), { kind: 'downloaded', label: 'File' });
  assert.deepEqual(episodeState(ep({ monitored: false, hasFile: true, episodeFile: { quality: { quality: { name: 'HDTV-720p' } } } }), now), { kind: 'downloaded', label: 'HDTV-720p' });
});

test('a running download shows its label and progress even if unmonitored', () => {
  assert.deepEqual(episodeState(ep({}), now, { status: 'downloading', progress: 0.25 }), { kind: 'downloading', label: 'Downloading', progress: 0.25 });
  assert.deepEqual(episodeState(ep({}), now, { status: 'paused', progress: 0.5 }), { kind: 'downloading', label: 'Paused', progress: 0.5 });
  assert.deepEqual(episodeState(ep({}), now, { status: 'queued', progress: 0 }), { kind: 'downloading', label: 'Queued', progress: 0 });
  assert.equal(episodeState(ep({ monitored: false }), now, { status: 'downloading', progress: 0.1 }).kind, 'downloading');
});

test('without file or download an episode is unmonitored, missing or unaired', () => {
  assert.deepEqual(episodeState(ep({ monitored: false }), now), { kind: 'unmonitored', label: 'Unmonitored' });
  assert.deepEqual(episodeState(ep({}), now), { kind: 'missing', label: 'Missing' });
  assert.deepEqual(episodeState(ep({ airDateUtc: '2027-01-01T00:00:00Z' }), now), { kind: 'unaired', label: 'Unaired' });
  assert.deepEqual(episodeState(ep({ airDateUtc: undefined }), now), { kind: 'unaired', label: 'Unaired' });
  assert.deepEqual(episodeState(ep({ airDateUtc: '2026-11-21T12:00:00Z' }), now), { kind: 'missing', label: 'Missing' });
});

test('the episode marker names the finale kinds', () => {
  assert.equal(episodeMarker({ finaleType: 'midseason' }), 'Midseason Finale');
  assert.equal(episodeMarker({ finaleType: 'season' }), 'Season Finale');
  assert.equal(episodeMarker({ finaleType: 'series' }), 'Series Finale');
  assert.equal(episodeMarker({ finaleType: 'premiere' }), '');
  assert.equal(episodeMarker({}), '');
});

test('seasons come newest first with their episodes in order, Specials last', () => {
  const seasons = [
    { seasonNumber: 0, monitored: false, statistics: { episodeFileCount: 0, episodeCount: 0, totalEpisodeCount: 74 } },
    { seasonNumber: 1, monitored: true, statistics: { episodeFileCount: 1, episodeCount: 2, totalEpisodeCount: 2, sizeOnDisk: 1000 } },
    { seasonNumber: 2, monitored: true },
  ];
  const episodes = [ep({ id: 3, seasonNumber: 1, episodeNumber: 2 }), ep({ id: 1, seasonNumber: 1, episodeNumber: 1 }), ep({ id: 9, seasonNumber: 0, episodeNumber: 1 })];
  const groups = groupSeasons(seasons, episodes);
  assert.deepEqual(groups.map((g) => g.number), [2, 1, 0]);
  assert.deepEqual(groups[1].episodes.map((e) => e.id), [3, 1]);
  assert.deepEqual(groups[2].episodes.map((e) => e.id), [9]);
  assert.equal(groups[1].summary, '1 / 2');
  assert.equal(groups[0].summary, '0 / 0');
  assert.equal(groups[2].summary, '0 / 0');
  assert.equal(groups[1].size, 1000);
  assert.equal(groups[0].size, 0);
  assert.equal(seasonLabel(0), 'Specials');
  assert.equal(seasonLabel(4), 'Season 4');
});

test('a season summary counts running downloads of episodes without a file', () => {
  const seasons = [{ seasonNumber: 1, monitored: true, statistics: { episodeFileCount: 0, episodeCount: 9 } }];
  const episodes = [ep({ id: 1, episodeNumber: 1 }), ep({ id: 2, episodeNumber: 2 }), ep({ id: 3, seasonNumber: 2, episodeNumber: 1 }), ep({ id: 4, episodeNumber: 3, hasFile: true })];
  const downloads = new Map([['S01E01', { status: 'downloading', progress: 0.5 }], ['S01E03', { status: 'downloading', progress: 1 }], ['S02E01', { status: 'downloading', progress: 0 }]]);
  const [group] = groupSeasons(seasons, episodes, downloads);
  assert.equal(group.summary, '0 + 1 / 9');
  assert.equal(group.tone, 'info');
});

test('the season tone is ok when complete, info when downloading, err when monitored and missing, warn when unmonitored and missing, also for an empty season', () => {
  const stat = (have: number, all: number) => ({ episodeFileCount: have, episodeCount: all });
  const tone = (monitored: boolean, have: number, all: number, downloads = new Map<string, { status: string; progress: number }>(), episodes: Episode[] = []) => groupSeasons([{ seasonNumber: 1, monitored, statistics: stat(have, all) }], episodes, downloads)[0].tone;
  assert.equal(tone(true, 10, 10), 'ok');
  assert.equal(tone(false, 10, 10), 'ok');
  assert.equal(tone(true, 3, 10), 'err');
  assert.equal(tone(false, 3, 10), 'warn');
  assert.equal(tone(false, 0, 10), 'warn');
  assert.equal(tone(false, 0, 0), 'warn');
  assert.equal(tone(true, 0, 0), 'err');
  assert.equal(tone(true, 3, 10, new Map([['S01E01', { status: 'downloading', progress: 0.1 }]]), [ep({})]), 'info');
  assert.equal(tone(false, 3, 10, new Map([['S01E01', { status: 'downloading', progress: 0.1 }]]), [ep({})]), 'info');
  assert.equal(tone(true, 10, 10, new Map([['S01E01', { status: 'downloading', progress: 0.1 }]]), [ep({})]), 'ok');
});

class FakeDoc {
  visibilityState = 'visible';
  listeners = new Set<() => void>();
  addEventListener(_type: 'visibilitychange', fn: () => void) {
    this.added++;
    this.listeners.add(fn);
  }
  removeEventListener(_type: 'visibilitychange', fn: () => void) {
    this.listeners.delete(fn);
  }
  added = 0;
  set(state: 'visible' | 'hidden') {
    this.visibilityState = state;
    for (const fn of [...this.listeners]) fn();
  }
}

const live = () => new AbortController().signal;
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

test('a command is followed until it completes', async () => {
  const states = ['queued', 'started', 'completed'];
  let calls = 0;
  const result = await awaitCommand(async () => ({ status: states[calls++] }), 0, 10, live(), new FakeDoc());
  assert.deepEqual(result, { state: 'completed', message: '' });
  assert.equal(calls, 3);
});

test('waiting in a hidden tab leaves no listener behind, finished or aborted', async () => {
  const doc = new FakeDoc();
  doc.set('hidden');
  let calls = 0;
  const seen = awaitCommand(async () => (calls++, { status: 'completed' }), 0, 3, live(), doc);
  await pause();
  assert.deepEqual([calls, doc.listeners.size], [0, 1]);
  doc.set('visible');
  assert.equal((await seen).state, 'completed');
  assert.equal(doc.listeners.size, 0);
  doc.set('hidden');
  const stop = new AbortController();
  void awaitCommand(async () => (calls++, { status: 'completed' }), 0, 3, stop.signal, doc).catch(() => undefined);
  await pause();
  stop.abort();
  await pause();
  assert.deepEqual([calls, doc.listeners.size, doc.added], [1, 0, 2]);
});

test('a failed, aborted or cancelled command reports its message', async () => {
  for (const status of ['failed', 'aborted', 'cancelled', 'orphaned']) {
    assert.deepEqual(await awaitCommand(async () => ({ status, message: 'Nope' }), 0, 3, live(), new FakeDoc()), { state: 'failed', message: 'Nope' }, status);
  }
  assert.deepEqual(await awaitCommand(async () => ({ status: 'failed' }), 0, 3, live(), new FakeDoc()), { state: 'failed', message: 'The command failed' });
});

test('a command that never ends is given up on after the tries', async () => {
  let calls = 0;
  assert.deepEqual(await awaitCommand(async () => (calls++, { status: 'started' }), 0, 4, live(), new FakeDoc()), { state: 'running', message: '' });
  assert.equal(calls, 4);
});

test('a lookup error while following ends the wait with its message', async () => {
  assert.deepEqual(await awaitCommand(async () => Promise.reject(new Error('boom')), 0, 3, live(), new FakeDoc()), { state: 'failed', message: 'boom' });
});

test('deleting sends DELETE with both flags explicitly', () => {
  assert.deepEqual(deleteCall('sonarr', 'sonarr-4k', 7, false, false), { method: 'DELETE', path: '/api/i/sonarr-4k/api/v3/series/7?deleteFiles=false&addImportListExclusion=false' });
  assert.deepEqual(deleteCall('radarr', 'radarr', 3, true, true), { method: 'DELETE', path: '/api/i/radarr/api/v3/movie/3?deleteFiles=true&addImportExclusion=true' });
  assert.deepEqual(deleteCall('sonarr', 's', 1, true, true).path, '/api/i/s/api/v3/series/1?deleteFiles=true&addImportListExclusion=true');
  assert.deepEqual(deleteCall('radarr', 'r', 1, false, false).path, '/api/i/r/api/v3/movie/1?deleteFiles=false&addImportExclusion=false');
});

const sonarrItem = { id: 7, title: 'X', year: 2020, status: 'continuing', monitored: true, path: '/tv/X', qualityProfileId: 4, tags: [1, 2], seriesType: 'anime', seasonFolder: false, seasons: [{ seasonNumber: 1, monitored: true }], extra: { a: 1 } };
const radarrItem = { id: 5, title: 'M', year: 2021, status: 'released', monitored: false, path: '/movies/M', qualityProfileId: 6, tags: [3], minimumAvailability: 'inCinemas', extra: 'keep' };

test('the edit form is filled from a Sonarr series', () => {
  assert.deepEqual(editForm('sonarr', sonarrItem), { monitored: true, profile: 4, path: '/tv/X', tags: [1, 2], seriesType: 'anime', seasonFolder: false, availability: 'announced', monitorNew: 'all' });
});

test('the edit form is filled from a Radarr movie', () => {
  assert.deepEqual(editForm('radarr', radarrItem), { monitored: false, profile: 6, path: '/movies/M', tags: [3], seriesType: 'standard', seasonFolder: true, availability: 'inCinemas', monitorNew: 'all' });
});

test('the edit form copies the tags instead of sharing the array', () => {
  const form = editForm('sonarr', sonarrItem);
  form.tags.push(9);
  assert.deepEqual(sonarrItem.tags, [1, 2]);
});

test('a different path counts as a path change', () => {
  assert.equal(pathChanged(sonarrItem, { ...editForm('sonarr', sonarrItem), path: '/tv/Y' }), true);
});

test('the unchanged path is no path change', () => {
  assert.equal(pathChanged(sonarrItem, editForm('sonarr', sonarrItem)), false);
});

test('spaces around the path are no path change', () => {
  assert.equal(pathChanged(sonarrItem, { ...editForm('sonarr', sonarrItem), path: '  /tv/X \t' }), false);
});

test('saving a series puts the whole object with moveFiles in the url', () => {
  const form = { ...editForm('sonarr', sonarrItem), monitored: false, profile: 9, path: ' /tv/Y ', tags: [5], seriesType: 'daily', seasonFolder: true };
  const call = editCall('sonarr', 's', sonarrItem, form, true);
  assert.equal(call.method, 'PUT');
  assert.equal(call.path, '/api/i/s/api/v3/series/7?moveFiles=true');
  assert.deepEqual(call.body, { ...sonarrItem, monitored: false, qualityProfileId: 9, path: '/tv/Y', tags: [5], seriesType: 'daily', seasonFolder: true, monitorNewItems: 'all' });
});

test('saving a movie puts the whole object with moveFiles in the url', () => {
  const form = { ...editForm('radarr', radarrItem), monitored: true, profile: 8, path: '/movies/N', tags: [], availability: 'released' };
  const call = editCall('radarr', 'r', radarrItem, form, false);
  assert.equal(call.method, 'PUT');
  assert.equal(call.path, '/api/i/r/api/v3/movie/5?moveFiles=false');
  assert.deepEqual(call.body, { ...radarrItem, monitored: true, qualityProfileId: 8, path: '/movies/N', tags: [], minimumAvailability: 'released' });
});

test('moveFiles is explicit for both values', () => {
  const form = editForm('sonarr', sonarrItem);
  assert.ok(editCall('sonarr', 's', sonarrItem, form, true).path.endsWith('?moveFiles=true'));
  assert.ok(editCall('sonarr', 's', sonarrItem, form, false).path.endsWith('?moveFiles=false'));
});

test('saving does not change the input object and keeps unknown fields', () => {
  const before = structuredClone(sonarrItem);
  const form = { ...editForm('sonarr', sonarrItem), path: '/tv/Z', tags: [7] };
  const call = editCall('sonarr', 's', sonarrItem, form, true);
  assert.deepEqual(sonarrItem, before);
  assert.deepEqual((call.body as typeof sonarrItem).extra, { a: 1 });
  assert.notEqual(call.body, sonarrItem);
});

test('a Sonarr body gets no minimumAvailability and a Radarr body no seriesType or seasonFolder', () => {
  const sBody = editCall('sonarr', 's', sonarrItem, editForm('sonarr', sonarrItem), false).body as Record<string, unknown>;
  assert.equal('minimumAvailability' in sBody, false);
  const rBody = editCall('radarr', 'r', radarrItem, editForm('radarr', radarrItem), false).body as Record<string, unknown>;
  assert.equal('seriesType' in rBody, false);
  assert.equal('seasonFolder' in rBody, false);
});

test('history urls ask for the series or the movie', () => {
  assert.equal(historyUrl('sonarr', 'sonarr-4k', 7), '/api/i/sonarr-4k/api/v3/history/series?seriesId=7');
  assert.equal(historyUrl('radarr', 'radarr', 5), '/api/i/radarr/api/v3/history/movie?movieId=5');
});

test('an empty history gives no rows', () => {
  assert.deepEqual(historyRows([]), []);
});

test('history rows are sorted newest first with readable labels', () => {
  const rows = historyRows([
    { id: 1, date: '2026-01-01T10:00:00Z', eventType: 'grabbed', sourceTitle: 'A' },
    { id: 2, date: '2026-03-01T10:00:00Z', eventType: 'downloadFolderImported', sourceTitle: 'B' },
    { id: 3, date: '2026-02-01T10:00:00Z', eventType: 'downloadFailed', sourceTitle: 'C' },
  ]);
  assert.deepEqual(rows.map((r) => [r.id, r.event, r.title]), [[2, 'Imported', 'B'], [3, 'Failed', 'C'], [1, 'Grabbed', 'A']]);
});

test('file deleted and renamed events share one label per kind and unknown types stay raw', () => {
  const rec = (id: number, eventType: string) => ({ id, date: '2026-01-01T00:00:00Z', eventType, sourceTitle: 't' });
  const events = historyRows([rec(1, 'episodeFileDeleted'), rec(2, 'movieFileDeleted'), rec(3, 'episodeFileRenamed'), rec(4, 'movieFileRenamed'), rec(5, 'seriesFolderImported'), rec(6, 'movieFolderImported'), rec(7, 'downloadIgnored'), rec(8, 'somethingNew')]).map((r) => r.event);
  assert.deepEqual(events, ['File deleted', 'File deleted', 'Renamed', 'Renamed', 'Folder imported', 'Folder imported', 'Ignored', 'somethingNew']);
});

test('the detail shows the padded episode and the quality joined by a dot', () => {
  const [row] = historyRows([{ id: 1, date: '2026-01-01T00:00:00Z', eventType: 'grabbed', sourceTitle: 'T', quality: { quality: { name: 'WEBDL-1080p' } }, episodeId: 5 }], [{ id: 5, seasonNumber: 1, episodeNumber: 2, title: 'Pilot', hasFile: true, monitored: true }]);
  assert.equal(row.detail, 'S01E02 · WEBDL-1080p');
});

test('an episode id that is not among the loaded episodes gives no episode code', () => {
  const [row] = historyRows([{ id: 1, date: '2026-01-01T00:00:00Z', eventType: 'grabbed', sourceTitle: 'T', episodeId: 99 }], [{ id: 5, seasonNumber: 1, episodeNumber: 2, title: 'P', hasFile: true, monitored: true }]);
  assert.equal(row.detail, '');
});

test('the detail has only the parts that exist', () => {
  const [episodeOnly] = historyRows([{ id: 1, date: '2026-01-01T00:00:00Z', eventType: 'grabbed', sourceTitle: 'T', episodeId: 9 }], [{ id: 9, seasonNumber: 12, episodeNumber: 103, title: 'X', hasFile: false, monitored: true }]);
  assert.equal(episodeOnly.detail, 'S12E103');
  const [qualityOnly] = historyRows([{ id: 2, date: '2026-01-01T00:00:00Z', eventType: 'grabbed', sourceTitle: 'T', quality: { quality: { name: 'Bluray-720p' } } }]);
  assert.equal(qualityOnly.detail, 'Bluray-720p');
  const [none] = historyRows([{ id: 3, date: '2026-01-01T00:00:00Z', eventType: 'grabbed', sourceTitle: 'T' }]);
  assert.equal(none.detail, '');
});

test('rows with the same date keep their original order', () => {
  const date = '2026-01-01T00:00:00Z';
  const rows = historyRows([1, 2, 3].map((id) => ({ id, date, eventType: 'grabbed', sourceTitle: 't' })));
  assert.deepEqual(rows.map((r) => r.id), [1, 2, 3]);
});

test('deleting never removes files or adds an exclusion unless asked', () => {
  assert.deepEqual(deleteDefaults(), { deleteFiles: false, exclusion: false });
});

test('editing never moves files unless asked', () => {
  assert.deepEqual(editDefaults(), { moveFiles: false });
});

test('leaving the page stops waiting for a command and asks no more', async () => {
  const leave = new AbortController();
  let calls = 0;
  const end = awaitCommand(async () => (calls++, { status: 'started' }), 1, 1000, leave.signal, new FakeDoc());
  await pause();
  leave.abort();
  assert.deepEqual(await end, { state: 'stopped', message: '' });
  const seen = calls;
  await pause();
  assert.equal(calls, seen);
});

class CountingSignal extends EventTarget {
  aborted = false;
  open = new Set<unknown>();
  addEventListener(type: string, fn: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
    if (type === 'abort') this.open.add(fn);
    super.addEventListener(type, fn, options);
  }
  removeEventListener(type: string, fn: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
    if (type === 'abort') this.open.delete(fn);
    super.removeEventListener(type, fn, options);
  }
}

test('no abort listener stays on the signal after the command ended', async () => {
  const ends: Array<() => { status: string; message?: string }> = [
    () => ({ status: 'completed' }),
    () => ({ status: 'failed', message: 'Nope' }),
    () => ({ status: 'started' }),
  ];
  for (const next of ends) {
    const signal = new CountingSignal();
    await awaitCommand(async () => next(), 0, 2, signal as unknown as AbortSignal, new FakeDoc());
    assert.equal(signal.open.size, 0);
  }
  const signal = new CountingSignal();
  await awaitCommand(async () => { throw new Error('boom'); }, 0, 2, signal as unknown as AbortSignal, new FakeDoc());
  assert.equal(signal.open.size, 0);
  const left = new CountingSignal();
  const end = awaitCommand(async () => ({ status: 'started' }), 1000, 5, left as unknown as AbortSignal, new FakeDoc());
  await pause();
  assert.ok(left.open.size > 0);
  left.aborted = true;
  left.dispatchEvent(new Event('abort'));
  assert.equal((await end).state, 'stopped');
  assert.equal(left.open.size, 0);
});

test('a page left before the command started does not ask at all', async () => {
  const leave = new AbortController();
  leave.abort();
  let calls = 0;
  assert.deepEqual(await awaitCommand(async () => (calls++, { status: 'started' }), 0, 5, leave.signal, new FakeDoc()), { state: 'stopped', message: '' });
  assert.equal(calls, 0);
});

test('a hidden tab is not asked about the command and the wait goes on when it is visible again', async () => {
  const doc = new FakeDoc();
  doc.visibilityState = 'hidden';
  let calls = 0;
  const end = awaitCommand(async () => (calls++, { status: calls < 2 ? 'started' : 'completed' }), 1, 10, live(), doc);
  await pause();
  assert.equal(calls, 0);
  doc.set('visible');
  assert.deepEqual(await end, { state: 'completed', message: '' });
  assert.equal(calls, 2);
  assert.equal(doc.listeners.size, 0);
});

test('the edit form takes the monitor-new setting of the series and defaults to all', () => {
  assert.equal(editForm('sonarr', { ...sonarrItem, monitorNewItems: 'none' }).monitorNew, 'none');
  assert.equal(editForm('sonarr', sonarrItem).monitorNew, 'all');
  assert.equal(editForm('radarr', { ...radarrItem, monitorNewItems: 'none' }).monitorNew, 'all');
});

test('saving a series sends monitorNewItems and saving a movie does not', () => {
  const sForm = { ...editForm('sonarr', sonarrItem), monitorNew: 'none' };
  assert.equal((editCall('sonarr', 's', sonarrItem, sForm, false).body as Record<string, unknown>).monitorNewItems, 'none');
  const rBody = editCall('radarr', 'r', radarrItem, editForm('radarr', radarrItem), false).body as Record<string, unknown>;
  assert.equal('monitorNewItems' in rBody, false);
});

test('the history of one episode is asked newest first and the instance is encoded', () => {
  assert.equal(episodeHistoryUrl('sonarr-4k', 12), '/api/i/sonarr-4k/api/v3/history?episodeId=12&pageSize=50&sortKey=date&sortDirection=descending');
  assert.equal(episodeHistoryUrl('a b', 3), '/api/i/a%20b/api/v3/history?episodeId=3&pageSize=50&sortKey=date&sortDirection=descending');
});

test('marking a history entry as failed posts to its failed endpoint without a body', () => {
  const call = markFailedCall('a b', 44);
  assert.deepEqual(call, { method: 'POST', path: '/api/i/a%20b/api/v3/history/failed/44' });
  assert.equal('body' in call, false);
});

test('neighbours wrap around the list', () => {
  assert.deepEqual(neighbours([1, 2, 3], 2), { prev: 1, next: 3 });
  assert.deepEqual(neighbours([1, 2, 3], 1), { prev: 3, next: 2 });
  assert.deepEqual(neighbours([1, 2, 3], 3), { prev: 2, next: 1 });
  assert.deepEqual(neighbours([5, 9], 5), { prev: 9, next: 9 });
});

test('neighbours are empty for short lists or unknown ids', () => {
  assert.deepEqual(neighbours([], 1), {});
  assert.deepEqual(neighbours([1], 1), {});
  assert.deepEqual(neighbours([1, 2, 3], 9), {});
});

test('the media summary joins audio, video and dynamic range and skips what is missing', () => {
  assert.equal(mediaSummary({ audioCodec: 'EAC3', audioChannels: 5.1, videoCodec: 'h265', videoDynamicRangeType: 'HDR10' }), 'EAC3 5.1 · h265 · HDR10');
  assert.equal(mediaSummary({ videoCodec: 'h264', videoDynamicRange: 'SDR' }), 'h264 · SDR');
  assert.equal(mediaSummary(undefined), '');
  assert.equal(mediaSummary({}), '');
});

test('rangeBetween returns the ids from one to the other in display order', () => {
  const ids = [10, 20, 30, 40, 50];
  assert.deepEqual(detailModule.rangeBetween(ids, 20, 40), [20, 30, 40]);
  assert.deepEqual(detailModule.rangeBetween(ids, 40, 20), [20, 30, 40]);
  assert.deepEqual(detailModule.rangeBetween(ids, 10, 50), ids);
  assert.deepEqual(detailModule.rangeBetween(ids, 50, 10), ids);
  assert.deepEqual(detailModule.rangeBetween(ids, 30, 40), [30, 40]);
});

test('rangeBetween follows the displayed order, not the numeric order', () => {
  assert.deepEqual(detailModule.rangeBetween([9, 3, 7, 1], 9, 7), [9, 3, 7]);
  assert.deepEqual(detailModule.rangeBetween([9, 3, 7, 1], 1, 3), [3, 7, 1]);
});

test('rangeBetween with the same id or an unknown id gives only the target', () => {
  const ids = [10, 20, 30];
  assert.deepEqual(detailModule.rangeBetween(ids, 20, 20), [20]);
  assert.deepEqual(detailModule.rangeBetween(ids, 99, 20), [20]);
  assert.deepEqual(detailModule.rangeBetween(ids, 20, 99), [99]);
  assert.deepEqual(detailModule.rangeBetween(ids, 98, 99), [99]);
  assert.deepEqual(detailModule.rangeBetween([], 1, 2), [2]);
  assert.deepEqual(detailModule.rangeBetween(ids, 20, 20).length, 1);
});

test('rangeBetween does not change its input', () => {
  const ids = [3, 2, 1];
  detailModule.rangeBetween(ids, 1, 3);
  assert.deepEqual(ids, [3, 2, 1]);
});

test('markRange toggles the clicked episode to the opposite of its state', () => {
  const ids = [10, 20, 30];
  assert.deepEqual(detailModule.markRange({ id: 20, monitored: true }, ids, 0, false), { ids: [20], monitored: false });
  assert.deepEqual(detailModule.markRange({ id: 20, monitored: false }, ids, 0, false), { ids: [20], monitored: true });
});

test('markRange with shift marks from the anchor to the clicked episode', () => {
  const ids = [10, 20, 30, 40];
  assert.deepEqual(detailModule.markRange({ id: 40, monitored: false }, ids, 20, true), { ids: [20, 30, 40], monitored: true });
  assert.deepEqual(detailModule.markRange({ id: 10, monitored: true }, ids, 30, true), { ids: [10, 20, 30], monitored: false });
});

test('markRange without shift or without an anchor marks only the clicked episode', () => {
  const ids = [10, 20, 30];
  assert.deepEqual(detailModule.markRange({ id: 30, monitored: true }, ids, 10, false), { ids: [30], monitored: false });
  assert.deepEqual(detailModule.markRange({ id: 30, monitored: true }, ids, 0, true), { ids: [30], monitored: false });
});

test('markRange stays in the season when the anchor is in another one', () => {
  assert.deepEqual(detailModule.markRange({ id: 20, monitored: false }, [10, 20, 30], 99, true), { ids: [20], monitored: true });
});
