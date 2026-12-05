import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bulkEditCall, bulkMonitoringCall, bulkRefreshCall, bulkRenameCall, bulkRenamePreviewUrls, bulkSearchCalls, hasChange, refreshLabel, renameCounts, searchLabel } from './library.ts';

const cmd = (instance: string, body: unknown) => ({ method: 'POST', path: `/api/i/${instance}/api/v3/command`, body });

test('sonarr bulk edit sends seriesType, seasonFolder and monitorNewItems', () => {
  const body = bulkEditCall('sonarr', 'i1', [1, 2], { seriesType: 'anime', seasonFolder: true, monitorNew: 'none' }).body;
  assert.deepEqual(body, { seriesIds: [1, 2], seriesType: 'anime', seasonFolder: true, monitorNewItems: 'none' });
});

test('seasonFolder false is a set value and stays in the body', () => {
  assert.deepEqual(bulkEditCall('sonarr', 'i1', [1], { seasonFolder: false }).body, { seriesIds: [1], seasonFolder: false });
});

test('radarr bulk edit sends minimumAvailability', () => {
  assert.deepEqual(bulkEditCall('radarr', 'i1', [3], { minAvailability: 'released' }).body, { movieIds: [3], minimumAvailability: 'released' });
});

test('unset new fields are not in the body', () => {
  assert.deepEqual(bulkEditCall('sonarr', 'i1', [1], { monitored: true }).body, { seriesIds: [1], monitored: true });
  assert.deepEqual(bulkEditCall('radarr', 'i1', [1], { monitored: true }).body, { movieIds: [1], monitored: true });
});

test('new fields combine with the existing ones', () => {
  const body = bulkEditCall('sonarr', 'i1', [1], { monitored: false, profile: 4, seriesType: 'daily', tags: { mode: 'add', ids: [2] } }).body;
  assert.deepEqual(body, { seriesIds: [1], monitored: false, qualityProfileId: 4, seriesType: 'daily', tags: [2], applyTags: 'add' });
});

test('root folder still always sends moveFiles', () => {
  assert.deepEqual(bulkEditCall('radarr', 'i1', [1], { rootFolder: '/m' }).body, { movieIds: [1], rootFolderPath: '/m', moveFiles: false });
});

test('hasChange is true for each new field, also seasonFolder false', () => {
  assert.equal(hasChange({ seriesType: 'anime' }), true);
  assert.equal(hasChange({ seasonFolder: true }), true);
  assert.equal(hasChange({ seasonFolder: false }), true);
  assert.equal(hasChange({ monitorNew: 'all' }), true);
  assert.equal(hasChange({ minAvailability: 'announced' }), true);
});

test('hasChange stays false for an empty change', () => {
  assert.equal(hasChange({}), false);
  assert.equal(hasChange({ profile: 0, rootFolder: '' }), false);
});

test('bulk refresh is one command call', () => {
  assert.deepEqual(bulkRefreshCall('sonarr', 'i1', [1, 2]), cmd('i1', { name: 'RefreshSeries', seriesIds: [1, 2] }));
  assert.deepEqual(bulkRefreshCall('radarr', 'i1', [5]), cmd('i1', { name: 'RefreshMovie', movieIds: [5] }));
});

test('bulk refresh and rename encode the instance id', () => {
  assert.equal(bulkRefreshCall('sonarr', 'a b/c', [1]).path, '/api/i/a%20b%2Fc/api/v3/command');
  assert.equal(bulkRenameCall('radarr', 'a b/c', [1]).path, '/api/i/a%20b%2Fc/api/v3/command');
});

test('bulk search sonarr is one call per series in order', () => {
  assert.deepEqual(bulkSearchCalls('sonarr', 'i1', [3, 1, 2]), [
    cmd('i1', { name: 'SeriesSearch', seriesId: 3 }),
    cmd('i1', { name: 'SeriesSearch', seriesId: 1 }),
    cmd('i1', { name: 'SeriesSearch', seriesId: 2 }),
  ]);
});

test('bulk search radarr is exactly one call with all ids', () => {
  assert.deepEqual(bulkSearchCalls('radarr', 'i1', [4, 5]), [cmd('i1', { name: 'MoviesSearch', movieIds: [4, 5] })]);
});

test('bulk search with no ids makes no calls', () => {
  assert.deepEqual(bulkSearchCalls('sonarr', 'i1', []), []);
  assert.deepEqual(bulkSearchCalls('radarr', 'i1', []), []);
});

test('bulk rename is one command call', () => {
  assert.deepEqual(bulkRenameCall('sonarr', 'i1', [1, 2]), cmd('i1', { name: 'RenameSeries', seriesIds: [1, 2] }));
  assert.deepEqual(bulkRenameCall('radarr', 'i1', [7]), cmd('i1', { name: 'RenameMovie', movieIds: [7] }));
});

test('rename preview urls: sonarr one per series', () => {
  assert.deepEqual(bulkRenamePreviewUrls('sonarr', 'i1', [2, 1]), ['/api/i/i1/api/v3/rename?seriesId=2', '/api/i/i1/api/v3/rename?seriesId=1']);
});

test('rename preview urls: radarr one url with all ids in order', () => {
  assert.deepEqual(bulkRenamePreviewUrls('radarr', 'i1', [2, 1]), ['/api/i/i1/api/v3/rename?movieId=2&movieId=1']);
});

test('rename preview urls: no ids, no urls', () => {
  assert.deepEqual(bulkRenamePreviewUrls('sonarr', 'i1', []), []);
  assert.deepEqual(bulkRenamePreviewUrls('radarr', 'i1', []), []);
});

test('rename preview urls encode the instance id', () => {
  assert.deepEqual(bulkRenamePreviewUrls('sonarr', 'a b', [1]), ['/api/i/a%20b/api/v3/rename?seriesId=1']);
  assert.deepEqual(bulkRenamePreviewUrls('radarr', 'a b', [1]), ['/api/i/a%20b/api/v3/rename?movieId=1']);
});

test('renameCounts counts entries per series or movie', () => {
  const m = renameCounts([{ seriesId: 1 }, { seriesId: 1 }, { seriesId: 2 }, { movieId: 9 }, { movieId: 9 }, { movieId: 9 }]);
  assert.deepEqual([...m], [[1, 2], [2, 1], [9, 3]]);
});

test('renameCounts ignores entries without ids and handles empty input', () => {
  assert.deepEqual([...renameCounts([{}, { seriesId: 4 }])], [[4, 1]]);
  assert.equal(renameCounts([]).size, 0);
});

test('bulk monitoring is one seasonpass call', () => {
  assert.deepEqual(bulkMonitoringCall('i1', [1, 2], 'future'), { method: 'POST', path: '/api/i/i1/api/v3/seasonpass', body: { series: [{ id: 1 }, { id: 2 }], monitoringOptions: { monitor: 'future' } } });
});

test('bulk monitoring with no ids has an empty series list and encodes the instance', () => {
  const call = bulkMonitoringCall('a b', [], 'all');
  assert.equal(call.path, '/api/i/a%20b/api/v3/seasonpass');
  assert.deepEqual((call.body as { series: unknown[] }).series, []);
});

test('refresh and search labels switch on the selection', () => {
  assert.equal(refreshLabel(0), 'Update all');
  assert.equal(refreshLabel(1), 'Update selected');
  assert.equal(refreshLabel(12), 'Update selected');
  assert.equal(searchLabel(0), 'Search all');
  assert.equal(searchLabel(1), 'Search selected');
  assert.equal(searchLabel(12), 'Search selected');
});
