import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  apiBase,
  backupPath,
  backupType,
  blocklistPath,
  blocklistRemove,
  commandCall,
  commandState,
  downloadName,
  durationText,
  hasDisks,
  intervalText,
  logFilePath,
  logPagePath,
  tailLines,
  validFileName,
  whenText,
} from './system.ts';
import { dateTimeText } from './format.ts';
import { useLang } from './i18n.ts';

test('the base path depends on the app: v3 for Sonarr and Radarr, v1 for Prowlarr', () => {
  assert.equal(apiBase('sonarr', 'sonarr'), '/api/i/sonarr/api/v3');
  assert.equal(apiBase('radarr-4k', 'radarr'), '/api/i/radarr-4k/api/v3');
  assert.equal(apiBase('prowlarr', 'prowlarr'), '/api/i/prowlarr/api/v1');
});

test('Prowlarr has no disk space endpoint, Sonarr and Radarr have one', () => {
  assert.equal(hasDisks('prowlarr'), false);
  assert.equal(hasDisks('sonarr'), true);
  assert.equal(hasDisks('radarr'), true);
});

test('a command is posted with its name only', () => {
  assert.deepEqual(commandCall('/b', 'Backup'), { method: 'POST', path: '/b/command', body: { name: 'Backup' } });
  assert.deepEqual(commandCall('/b', 'RefreshMonitoredDownloads'), { method: 'POST', path: '/b/command', body: { name: 'RefreshMonitoredDownloads' } });
});

test('durations read as seconds, minutes or hours', () => {
  assert.equal(durationText('00:00:00.1017052'), '0.1 s');
  assert.equal(durationText('00:00:05.4'), '5.4 s');
  assert.equal(durationText('00:01:05.5'), '1 min 5 s');
  assert.equal(durationText('01:02:05'), '1 h 2 min');
});

test('a duration of ten years or more, an empty one and a missing one show a dash', () => {
  assert.equal(durationText('739940.10:27:16.1046290'), '–');
  assert.equal(durationText(''), '–');
  assert.equal(durationText(undefined), '–');
});

test('intervals read as every minute, hour, day or n units, 0 is manual', () => {
  assert.equal(intervalText(15), 'every 15 minutes');
  assert.equal(intervalText(1), 'every minute');
  assert.equal(intervalText(60), 'every hour');
  assert.equal(intervalText(360), 'every 6 hours');
  assert.equal(intervalText(90), 'every 90 minutes');
  assert.equal(intervalText(1440), 'every day');
  assert.equal(intervalText(10080), 'every 7 days');
  assert.equal(intervalText(0), 'manual');
});

test('command states map the status and the result to a label and a tone', () => {
  assert.deepEqual(commandState({ status: 'queued' }), { label: 'Queued', tone: 'busy' });
  assert.deepEqual(commandState({ status: 'started' }), { label: 'Running', tone: 'busy' });
  assert.deepEqual(commandState({ status: 'completed', result: 'successful' }), { label: 'Done', tone: 'ok' });
  assert.deepEqual(commandState({ status: 'completed', result: 'unsuccessful' }), { label: 'Failed', tone: 'err' });
  assert.deepEqual(commandState({ status: 'completed' }), { label: 'Done', tone: 'ok' });
  assert.deepEqual(commandState({ status: 'completed', result: 'unknown' }), { label: 'Failed', tone: 'err' });
  assert.deepEqual(commandState({ status: 'failed' }), { label: 'Failed', tone: 'err' });
  assert.deepEqual(commandState({ status: 'aborted' }), { label: 'Cancelled', tone: 'dim' });
  assert.deepEqual(commandState({ status: 'cancelled' }), { label: 'Cancelled', tone: 'dim' });
  assert.deepEqual(commandState({ status: 'orphaned' }), { label: 'Unknown', tone: 'dim' });
});

test('file names are plain: letters, digits, dot, underscore and dash, no leading dot', () => {
  assert.equal(validFileName('sonarr.debug.0.txt'), true);
  assert.equal(validFileName('sonarr_backup-2026.zip'), true);
  for (const bad of ['../x', 'a/b', 'a\\b', '.hidden', '', 'a b', 'a%2Fb', 'x?y']) {
    assert.equal(validFileName(bad), false, bad);
  }
});

test('the path of a log file is below the base, a bad name is an error', () => {
  assert.equal(logFilePath('/b', 'sonarr.txt'), '/b/log/file/sonarr.txt');
  assert.throws(() => logFilePath('/b', '../config.xml'), Error);
  assert.throws(() => logFilePath('/b', ''), Error);
});

test('the log table asks for 50 rows, newest first, with an optional level', () => {
  assert.equal(logPagePath('/b', 2), '/b/log?page=2&pageSize=50&sortKey=time&sortDirection=descending');
  assert.equal(logPagePath('/b', 1, 'warn'), '/b/log?page=1&pageSize=50&sortKey=time&sortDirection=descending&level=warn');
  assert.equal(logPagePath('/b', 1, ''), '/b/log?page=1&pageSize=50&sortKey=time&sortDirection=descending');
});

test('the log tail keeps the last lines and counts the dropped ones', () => {
  assert.deepEqual(tailLines('a\nb\nc\nd', 2), { text: 'c\nd', dropped: 2 });
  assert.deepEqual(tailLines('a\nb', 5), { text: 'a\nb', dropped: 0 });
  assert.deepEqual(tailLines('a\nb\n', 5), { text: 'a\nb\n', dropped: 0 });
  assert.deepEqual(tailLines('a\nb\n', 2), { text: 'a\nb\n', dropped: 0 });
  assert.equal(tailLines('a\nb\nc\n', 2).dropped, 1);
  assert.deepEqual(tailLines('', 3), { text: '', dropped: 0 });
  assert.equal(tailLines('a\nb\nc', 1).text, 'c');
});

test('a backup is downloaded through the proxy without any key', () => {
  assert.equal(backupPath('sonarr', { type: 'manual', name: 'sonarr_backup_v4.0.20_2026.11.22_10.00.00.zip' }), '/api/i/sonarr/backup/manual/sonarr_backup_v4.0.20_2026.11.22_10.00.00.zip');
  assert.equal(backupPath('radarr', { type: 'scheduled', name: 'a.zip' }), '/api/i/radarr/backup/scheduled/a.zip');
  assert.ok(!/apikey/i.test(backupPath('s', { type: 'update', name: 'a.zip' })));
  assert.throws(() => backupPath('s', { type: 'manual', name: '../a.zip' }), Error);
  assert.throws(() => backupPath('s', { type: '../x', name: 'a.zip' }), Error);
  assert.throws(() => backupPath('s', { type: 'manual', name: '' }), Error);
});

test('the download name comes from the Content-Disposition header', () => {
  assert.equal(downloadName('attachment; filename="x.zip"', 'fb.zip'), 'x.zip');
  assert.equal(downloadName('attachment; filename=x.zip', 'fb.zip'), 'x.zip');
  assert.equal(downloadName("attachment; filename*=UTF-8''x%20y.zip", 'fb.zip'), 'x y.zip');
  assert.equal(downloadName('attachment; filename="a/b.zip"', 'fb.zip'), 'b.zip');
  assert.equal(downloadName('attachment; filename="..\\b.zip"', 'fb.zip'), 'b.zip');
  assert.equal(downloadName(null, 'fb.zip'), 'fb.zip');
  assert.equal(downloadName('attachment', 'fb.zip'), 'fb.zip');
});

test('the blocklist is read 50 rows at a time, newest first', () => {
  assert.equal(blocklistPath('/b', 3), '/b/blocklist?page=3&pageSize=50&sortKey=date&sortDirection=descending');
});

test('one blocklist entry is deleted by id, several in one bulk call', () => {
  assert.deepEqual(blocklistRemove('/b', [7]), { method: 'DELETE', path: '/b/blocklist/7' });
  assert.deepEqual(blocklistRemove('/b', [7, 9]), { method: 'DELETE', path: '/b/blocklist/bulk', body: { ids: [7, 9] } });
});

test('a time shows in local format, the empty .NET date and broken values show a dash', () => {
  assert.equal(whenText('2026-11-22T10:27:42Z'), dateTimeText(new Date('2026-11-22T10:27:42Z')));
  assert.equal(whenText('0001-01-01T00:00:00Z'), '–');
  assert.equal(whenText(undefined), '–');
  assert.equal(whenText('soon'), '–');
});

test('backup types are named in the chosen language and unknown types stay as the app sends them', () => {
  useLang('de');
  assert.equal(backupType('manual'), 'Manuell');
  assert.equal(backupType('scheduled'), 'Geplant');
  assert.equal(backupType('nightly'), 'nightly');
  useLang('en');
  assert.equal(backupType('manual'), 'Manual');
});
