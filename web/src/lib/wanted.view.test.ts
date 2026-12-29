import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  wantedUrl, wantedSorts, defaultWantedView, unmonitorCall, interactiveTarget, rowRoute,
  wantedFields, wantedFieldsKey, storedWantedFields, wantedCells,
  type WantedRecord, type WantedView,
} from './wanted.ts';
import { dateText } from './format.ts';
import type { QueueItem } from './activity.ts';

const base = '/api/i/inst/api/v3/wanted';
const view = (over: Partial<WantedView> = {}): WantedView => ({ filter: 'monitored', sortKey: '', direction: 'ascending', ...over });

test('without a view the url stays as before', () => {
  assert.equal(wantedUrl('sonarr', 'inst', 'missing', 2), `${base}/missing?page=2&pageSize=50&monitored=true&includeSeries=true`);
  assert.equal(wantedUrl('radarr', 'inst', 'cutoff', 1), `${base}/cutoff?page=1&pageSize=50&monitored=true`);
});

test('a view adds monitored flag, series, episode file and sort in order', () => {
  assert.equal(
    wantedUrl('sonarr', 'inst', 'cutoff', 3, view({ sortKey: 'episodes.airDateUtc', direction: 'descending' })),
    `${base}/cutoff?page=3&pageSize=50&monitored=true&includeSeries=true&includeEpisodeFile=true&sortKey=episodes.airDateUtc&sortDirection=descending`,
  );
  assert.equal(
    wantedUrl('sonarr', 'inst', 'missing', 1, view({ filter: 'unmonitored', sortKey: 'series.sortTitle' })),
    `${base}/missing?page=1&pageSize=50&monitored=false&includeSeries=true&sortKey=series.sortTitle&sortDirection=ascending`,
  );
});

test('radarr never gets series or episode file parameters', () => {
  assert.equal(
    wantedUrl('radarr', 'inst', 'cutoff', 1, view({ sortKey: 'movieMetadata.year', direction: 'descending' })),
    `${base}/cutoff?page=1&pageSize=50&monitored=true&sortKey=movieMetadata.year&sortDirection=descending`,
  );
  assert.equal(wantedUrl('radarr', 'inst', 'missing', 1, view({ filter: 'unmonitored' })), `${base}/missing?page=1&pageSize=50&monitored=false`);
});

test('an empty sort key leaves out the sort parameters, a given one is encoded', () => {
  assert.ok(!wantedUrl('sonarr', 'inst', 'missing', 1, view()).includes('sortKey'));
  assert.ok(!wantedUrl('sonarr', 'inst', 'missing', 1, view()).includes('sortDirection'));
  assert.ok(wantedUrl('radarr', 'inst', 'missing', 1, view({ sortKey: 'a b&c' })).endsWith('&sortKey=a%20b%26c&sortDirection=ascending'));
});

test('the instance id is encoded in the url', () => {
  assert.ok(wantedUrl('radarr', 'my radarr', 'missing', 1, view()).startsWith('/api/i/my%20radarr/api/v3/wanted/missing?'));
});

test('sort choices per app', () => {
  assert.deepEqual(wantedSorts('sonarr'), [
    { key: 'series.sortTitle', label: 'Series' },
    { key: 'episodes.airDateUtc', label: 'Air Date' },
    { key: 'episodes.lastSearchTime', label: 'Last Searched' },
  ]);
  assert.deepEqual(wantedSorts('radarr'), [
    { key: 'movieMetadata.sortTitle', label: 'Movie' },
    { key: 'movieMetadata.year', label: 'Year' },
    { key: 'movieMetadata.inCinemas', label: 'In Cinemas' },
    { key: 'movieMetadata.digitalRelease', label: 'Digital' },
    { key: 'movieMetadata.physicalRelease', label: 'Physical' },
    { key: 'movies.lastSearchTime', label: 'Last Searched' },
  ]);
});

test('default views', () => {
  assert.deepEqual(defaultWantedView('sonarr'), { filter: 'monitored', sortKey: 'episodes.airDateUtc', direction: 'descending' });
  assert.deepEqual(defaultWantedView('radarr'), { filter: 'monitored', sortKey: 'movieMetadata.sortTitle', direction: 'ascending' });
  for (const t of ['sonarr', 'radarr'] as const) assert.ok(wantedSorts(t).some((s) => s.key === defaultWantedView(t).sortKey));
});

test('unmonitor calls', () => {
  assert.deepEqual(unmonitorCall('sonarr', 's', [1, 2]), { method: 'PUT', path: '/api/i/s/api/v3/episode/monitor', body: { episodeIds: [1, 2], monitored: false } });
  assert.deepEqual(unmonitorCall('radarr', 'r', [7]), { method: 'PUT', path: '/api/i/r/api/v3/movie/editor', body: { movieIds: [7], monitored: false } });
  assert.deepEqual(unmonitorCall('radarr', 'r', []).body, { movieIds: [], monitored: false });
});

test('unmonitor encodes an instance id with a space', () => {
  assert.equal(unmonitorCall('sonarr', 'my sonarr', [1]).path, '/api/i/my%20sonarr/api/v3/episode/monitor');
  assert.equal(unmonitorCall('radarr', 'my radarr', [1]).path, '/api/i/my%20radarr/api/v3/movie/editor');
});

test('interactive search targets', () => {
  assert.deepEqual(interactiveTarget('sonarr', { id: 12 }), { kind: 'episode', id: 12 });
  assert.deepEqual(interactiveTarget('radarr', { id: 13 }), { kind: 'movie', id: 13 });
});

test('row routes open the series with the episode or the movie', () => {
  assert.deepEqual(rowRoute('sonarr', 'inst', { id: 9, seriesId: 5 }), { page: 'app', id: 'inst', area: 'library', item: 5, episode: 9 });
  assert.deepEqual(rowRoute('radarr', 'inst', { id: 9, movieId: 9 }), { page: 'app', id: 'inst', area: 'library', item: 9 });
  assert.ok(!('episode' in rowRoute('radarr', 'inst', { id: 9, movieId: 9 })));
});

test('field lists per app and list', () => {
  const keys = (t: 'sonarr' | 'radarr', k: 'missing' | 'cutoff') => wantedFields(t, k).map((f) => f.key);
  assert.deepEqual(wantedFields('sonarr', 'missing'), [
    { key: 'airDate', label: 'Air Date' }, { key: 'lastSearched', label: 'Last Searched' }, { key: 'status', label: 'Status' },
  ]);
  assert.deepEqual(wantedFields('sonarr', 'cutoff'), [
    { key: 'airDate', label: 'Air Date' }, { key: 'lastSearched', label: 'Last Searched' }, { key: 'languages', label: 'Languages' }, { key: 'status', label: 'Status' },
  ]);
  assert.deepEqual(wantedFields('radarr', 'missing'), [
    { key: 'year', label: 'Year' }, { key: 'inCinemas', label: 'In Cinemas' }, { key: 'digital', label: 'Digital Release' },
    { key: 'physical', label: 'Physical Release' }, { key: 'lastSearched', label: 'Last Searched' }, { key: 'status', label: 'Status' },
  ]);
  assert.deepEqual(keys('radarr', 'cutoff'), ['year', 'lastSearched', 'languages', 'status']);
});

test('field storage key', () => {
  assert.equal(wantedFieldsKey('sonarr'), 'arrhub.wanted.fields.sonarr');
  assert.equal(wantedFieldsKey('radarr'), 'arrhub.wanted.fields.radarr');
});

test('stored fields fall back to the columns of the original', () => {
  const all = ['airDate', 'status'];
  assert.deepEqual(storedWantedFields('sonarr', 'missing', null), all);
  assert.deepEqual(storedWantedFields('sonarr', 'missing', '{not json'), all);
  assert.deepEqual(storedWantedFields('sonarr', 'missing', ''), all);
  assert.deepEqual(storedWantedFields('sonarr', 'missing', '{"a":1}'), all);
  assert.deepEqual(storedWantedFields('sonarr', 'missing', '"status"'), all);
  assert.deepEqual(storedWantedFields('sonarr', 'missing', '5'), all);
  assert.deepEqual(storedWantedFields('sonarr', 'missing', 'null'), all);
});

test('stored fields keep known keys only, once, in list order', () => {
  assert.deepEqual(storedWantedFields('sonarr', 'missing', '["status","airDate","status","bogus"]'), ['airDate', 'status']);
  assert.deepEqual(storedWantedFields('sonarr', 'missing', '["quality","languages"]'), []);
  assert.deepEqual(storedWantedFields('sonarr', 'cutoff', '["status","languages"]'), ['languages', 'status']);
  assert.deepEqual(storedWantedFields('radarr', 'missing', '[]'), []);
  assert.deepEqual(storedWantedFields('radarr', 'missing', '[1,null,"year"]'), ['year']);
  assert.deepEqual(storedWantedFields('radarr', 'cutoff', '["status","quality","lastSearched"]'), ['lastSearched', 'status']);
});

const q = (over: Partial<QueueItem>): QueueItem => ({
  key: 'k', instance: 'inst', type: 'sonarr', title: 't', size: 0, left: 0, progress: 0, timeLeft: 0, status: 'downloading', warnings: [], ...over,
});
const ep: WantedRecord = { id: 9, title: 'Ep', seriesId: 5, seasonNumber: 1, episodeNumber: 2 };
const ctx = (queue: QueueItem[] = [], instance = 'inst') => ({ instance, queue });

test('cells always carry every key, empty when there is nothing', () => {
  const cells = wantedCells('radarr', 'missing', { id: 1, title: 'M' }, ctx());
  assert.deepEqual(Object.keys(cells).sort(), ['airDate', 'digital', 'inCinemas', 'languages', 'lastSearched', 'physical', 'state', 'status', 'year']);
  for (const k of Object.keys(cells)) if (k !== 'status' && k !== 'state') assert.equal(cells[k], '', k);
  assert.equal(cells.status, 'Missing');
  assert.equal(cells.state, 'missing');
  const s = wantedCells('sonarr', 'missing', ep, ctx());
  assert.equal(s.airDate, '');
  assert.equal(s.lastSearched, '');
  assert.equal(s.languages, '');
});

test('date and year cells', () => {
  const r: WantedRecord = {
    id: 1, title: 'M', airDateUtc: '2026-11-20T01:00:00Z', lastSearchTime: '2026-12-01T10:00:00Z',
    inCinemas: '2026-01-05T00:00:00Z', digitalRelease: '2026-03-10T00:00:00Z', physicalRelease: '2026-04-15T00:00:00Z', year: 2026,
  };
  const c = wantedCells('radarr', 'missing', r, ctx());
  assert.equal(c.airDate, dateText('2026-11-20T01:00:00Z'));
  assert.equal(c.lastSearched, dateText('2026-12-01T10:00:00Z'));
  assert.equal(c.inCinemas, dateText('2026-01-05T00:00:00Z'));
  assert.equal(c.digital, dateText('2026-03-10T00:00:00Z'));
  assert.equal(c.physical, dateText('2026-04-15T00:00:00Z'));
  assert.equal(c.year, '2026');
});

test('the status of a cutoff row is the quality of its file, the languages come from it too', () => {
  const file = { quality: { quality: { name: 'WEBDL-1080p' } }, languages: [{ name: 'English' }, { name: 'German' }] };
  const s = wantedCells('sonarr', 'cutoff', { ...ep, episodeFile: file }, ctx());
  assert.equal(s.status, 'WEBDL-1080p');
  assert.equal(s.state, 'quality');
  assert.equal(s.languages, 'English, German');
  const r = wantedCells('radarr', 'cutoff', { id: 2, title: 'M', movieFile: file }, ctx());
  assert.equal(r.status, 'WEBDL-1080p');
  assert.equal(r.languages, 'English, German');
  const wrong = wantedCells('radarr', 'cutoff', { id: 2, title: 'M', episodeFile: file }, ctx());
  assert.equal(wrong.state, 'missing');
  assert.equal(wrong.languages, '');
  const wrongS = wantedCells('sonarr', 'cutoff', { ...ep, movieFile: file }, ctx());
  assert.equal(wrongS.state, 'missing');
});

test('partial files count as missing', () => {
  assert.equal(wantedCells('sonarr', 'cutoff', { ...ep, episodeFile: {} }, ctx()).state, 'missing');
  assert.equal(wantedCells('sonarr', 'cutoff', { ...ep, episodeFile: { quality: {} } }, ctx()).state, 'missing');
  assert.equal(wantedCells('sonarr', 'cutoff', { ...ep, episodeFile: { languages: [] } }, ctx()).languages, '');
  assert.equal(wantedCells('sonarr', 'cutoff', { ...ep, episodeFile: { languages: [{ name: 'English' }] } }, ctx()).languages, 'English');
});

test('sonarr status without a queue entry', () => {
  assert.equal(wantedCells('sonarr', 'missing', ep, ctx()).status, 'Missing');
  assert.equal(wantedCells('sonarr', 'cutoff', ep, ctx()).status, 'Missing');
});

test('a movie without a file is missing, whatever its release state', () => {
  for (const status of ['announced', 'inCinemas', 'released', undefined]) assert.equal(wantedCells('radarr', 'missing', { id: 1, title: 'M', status }, ctx()).status, 'Missing');
});

test('a queue entry of the same series and episode sets the status label', () => {
  const label = (status: string) => wantedCells('sonarr', 'missing', ep, ctx([q({ seriesId: 5, episodes: ['1x02'], status })])).status;
  assert.equal(label('paused'), 'Paused');
  assert.equal(label('queued'), 'Queued');
  assert.equal(label('completed'), 'Importing');
  assert.equal(label('downloading'), 'Downloading');
  assert.equal(label('warning'), 'Warning');
  assert.equal(label('delay'), 'Pending');
  assert.equal(label(''), 'Downloading');
  assert.equal(label('PAUSED'), 'Paused');
  assert.equal(label('Queued'), 'Queued');
  assert.equal(label('Completed'), 'Importing');
});

test('a season pack with several codes matches each of its episodes', () => {
  const pack = q({ seriesId: 5, episodes: ['1x01', '1x02', '1x03'], status: 'queued' });
  assert.equal(wantedCells('sonarr', 'missing', ep, ctx([pack])).status, 'Queued');
  assert.equal(wantedCells('sonarr', 'missing', { ...ep, episodeNumber: 3 }, ctx([pack])).status, 'Queued');
  assert.equal(wantedCells('sonarr', 'missing', { ...ep, episodeNumber: 4 }, ctx([pack])).status, 'Missing');
});

test('queue entries that do not belong to the record are ignored', () => {
  const other = (over: Partial<QueueItem>) => wantedCells('sonarr', 'cutoff', ep, ctx([q({ seriesId: 5, episodes: ['1x02'], ...over })])).status;
  assert.equal(other({ instance: 'other' }), 'Missing');
  assert.equal(other({ seriesId: 6 }), 'Missing');
  assert.equal(other({ episodes: ['1x03'] }), 'Missing');
  assert.equal(other({ episodes: ['2x02'] }), 'Missing');
  assert.equal(other({ episodes: [] }), 'Missing');
  assert.equal(other({ episodes: undefined }), 'Missing');
  assert.equal(other({ seriesId: undefined }), 'Missing');
  assert.equal(other({}), 'Downloading');
});

test('season and episode numbers are padded to two digits', () => {
  const r: WantedRecord = { id: 1, title: 'E', seriesId: 5, seasonNumber: 12, episodeNumber: 103 };
  assert.equal(wantedCells('sonarr', 'missing', r, ctx([q({ seriesId: 5, episodes: ['12x103'], status: 'paused' })])).status, 'Paused');
  const r2: WantedRecord = { id: 1, title: 'E', seriesId: 5, seasonNumber: 3, episodeNumber: 7 };
  assert.equal(wantedCells('sonarr', 'missing', r2, ctx([q({ seriesId: 5, episodes: ['3x07'], status: 'paused' })])).status, 'Paused');
  assert.equal(wantedCells('sonarr', 'missing', r2, ctx([q({ seriesId: 5, episodes: ['3x7'], status: 'paused' })])).status, 'Missing');
});

test('the queue instance is compared with the context instance', () => {
  const item = q({ instance: 'inst', seriesId: 5, episodes: ['1x02'], status: 'paused' });
  assert.equal(wantedCells('sonarr', 'missing', ep, ctx([item], 'inst')).status, 'Paused');
  assert.equal(wantedCells('sonarr', 'missing', ep, ctx([item], 'inst2')).status, 'Missing');
});

test('radarr matches the queue by movie id and instance', () => {
  const rec: WantedRecord = { id: 8, title: 'M', status: 'released' };
  const item = (over: Partial<QueueItem>) => q({ type: 'radarr', movieId: 8, status: 'paused', ...over });
  assert.equal(wantedCells('radarr', 'missing', rec, ctx([item({})])).status, 'Paused');
  assert.equal(wantedCells('radarr', 'missing', rec, ctx([item({ status: 'completed' })])).status, 'Importing');
  assert.equal(wantedCells('radarr', 'missing', rec, ctx([item({ movieId: 9 })])).status, 'Missing');
  assert.equal(wantedCells('radarr', 'missing', rec, ctx([item({ instance: 'other' })])).status, 'Missing');
  assert.equal(wantedCells('radarr', 'missing', rec, ctx([item({ movieId: undefined })])).status, 'Missing');
});

test('the first matching queue entry among several wins over non matching ones', () => {
  const list = [q({ seriesId: 6, episodes: ['1x02'], status: 'paused' }), q({ seriesId: 5, episodes: ['1x02'], status: 'queued' })];
  assert.equal(wantedCells('sonarr', 'missing', ep, ctx(list)).status, 'Queued');
});
