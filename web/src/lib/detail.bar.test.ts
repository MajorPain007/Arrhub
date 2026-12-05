import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detailActions, monitorOptions, seasonPassCall, historyUrl } from './detail.ts';
import { renameUrl, fileRows, type FileRecord } from './files.ts';

test('Sonarr toolbar keeps the original order and groups', () => {
  assert.deepEqual(detailActions('sonarr'), [
    { key: 'refresh', label: 'Refresh & Scan', group: 0 },
    { key: 'search', label: 'Search Monitored', group: 0 },
    { key: 'rename', label: 'Preview Rename', group: 1 },
    { key: 'files', label: 'Manage Episodes', group: 1 },
    { key: 'history', label: 'History', group: 1 },
    { key: 'monitoring', label: 'Series Monitoring', group: 2 },
    { key: 'edit', label: 'Edit', group: 2 },
    { key: 'delete', label: 'Delete', group: 2 },
    { key: 'expand', label: 'Expand All', group: 3 },
  ]);
});

test('Radarr toolbar keeps the original order and groups', () => {
  assert.deepEqual(detailActions('radarr'), [
    { key: 'refresh', label: 'Refresh & Scan', group: 0 },
    { key: 'search', label: 'Search Movie', group: 0 },
    { key: 'interactive', label: 'Interactive Search', group: 0 },
    { key: 'rename', label: 'Preview Rename', group: 1 },
    { key: 'files', label: 'Manage Files', group: 1 },
    { key: 'history', label: 'History', group: 1 },
    { key: 'edit', label: 'Edit', group: 2 },
    { key: 'delete', label: 'Delete', group: 2 },
  ]);
});

test('series monitoring options', () => {
  assert.deepEqual(monitorOptions, [
    { value: 'all', label: 'All Episodes' },
    { value: 'future', label: 'Future Episodes' },
    { value: 'missing', label: 'Missing Episodes' },
    { value: 'existing', label: 'Existing Episodes' },
    { value: 'recent', label: 'Recent Episodes' },
    { value: 'pilot', label: 'Pilot Episode' },
    { value: 'firstSeason', label: 'First Season' },
    { value: 'lastSeason', label: 'Last Season' },
    { value: 'monitorSpecials', label: 'Monitor Specials' },
    { value: 'unmonitorSpecials', label: 'Unmonitor Specials' },
    { value: 'none', label: 'None' },
  ]);
});

test('seasonPassCall posts the monitoring option for one series', () => {
  assert.deepEqual(seasonPassCall('main', 7, 'missing'), {
    method: 'POST',
    path: '/api/i/main/api/v3/seasonpass',
    body: { series: [{ id: 7 }], monitoringOptions: { monitor: 'missing' } },
  });
});

test('seasonPassCall encodes the instance name', () => {
  assert.equal(seasonPassCall('my inst', 1, 'all').path, '/api/i/my%20inst/api/v3/seasonpass');
});

test('historyUrl without season is unchanged', () => {
  assert.equal(historyUrl('sonarr', 'a', 5), '/api/i/a/api/v3/history/series?seriesId=5');
  assert.equal(historyUrl('radarr', 'a', 5), '/api/i/a/api/v3/history/movie?movieId=5');
});

test('historyUrl adds the season for Sonarr only', () => {
  assert.equal(historyUrl('sonarr', 'a', 5, 2), '/api/i/a/api/v3/history/series?seriesId=5&seasonNumber=2');
  assert.equal(historyUrl('sonarr', 'a', 5, 0), '/api/i/a/api/v3/history/series?seriesId=5&seasonNumber=0');
  assert.equal(historyUrl('radarr', 'a', 5, 2), '/api/i/a/api/v3/history/movie?movieId=5');
});

test('renameUrl with and without season', () => {
  assert.equal(renameUrl('sonarr', 'a', 5), '/api/i/a/api/v3/rename?seriesId=5');
  assert.equal(renameUrl('radarr', 'a', 5), '/api/i/a/api/v3/rename?movieId=5');
  assert.equal(renameUrl('sonarr', 'a', 5, 3), '/api/i/a/api/v3/rename?seriesId=5&seasonNumber=3');
  assert.equal(renameUrl('sonarr', 'a', 5, 0), '/api/i/a/api/v3/rename?seriesId=5&seasonNumber=0');
  assert.equal(renameUrl('radarr', 'a', 5, 3), '/api/i/a/api/v3/rename?movieId=5');
});

const file = (id: number, relativePath: string, seasonNumber?: number): FileRecord => ({ id, relativePath, path: `/x/${relativePath}`, size: id, seasonNumber });

test('fileRows filters by season and keeps name sorting', () => {
  const raw = [file(1, 'S02E10.mkv', 2), file(2, 'S01E01.mkv', 1), file(3, 'S02E02.mkv', 2), file(4, 'S00E01.mkv', 0)];
  assert.deepEqual(fileRows(raw, 2).map((r) => r.name), ['S02E02.mkv', 'S02E10.mkv']);
  assert.deepEqual(fileRows(raw, 0).map((r) => r.name), ['S00E01.mkv']);
  assert.deepEqual(fileRows(raw, 9), []);
});

test('fileRows without season returns all files', () => {
  const raw = [file(1, 'b.mkv', 2), file(2, 'a.mkv', 1), file(3, 'c.mkv')];
  assert.deepEqual(fileRows(raw).map((r) => r.name), ['a.mkv', 'b.mkv', 'c.mkv']);
});
