import { test } from 'node:test';
import assert from 'node:assert/strict';
import { powerCall, resetKeyPath, clearCall, deleteBackupCall, logFilePath, logFilesPath, maxUpload, restoreCall, restoreUploadPath, restoreVerdict, uploadProblem } from './system.ts';

const base = '/api/i/sonarr/api/v3';

test('restore, delete and upload go to the backup endpoints of the app', () => {
  assert.deepEqual(restoreCall(base, 7), { method: 'POST', path: `${base}/system/backup/restore/7` });
  assert.deepEqual(deleteBackupCall(base, 7), { method: 'DELETE', path: `${base}/system/backup/7` });
  assert.equal(restoreUploadPath(base), `${base}/system/backup/restore/upload`);
});

test('an upload must be a zip within the size arrhub passes on', () => {
  assert.equal(uploadProblem({ name: 'b.zip', size: 10 }), '');
  assert.equal(uploadProblem({ name: 'B.ZIP', size: maxUpload }), '');
  assert.match(uploadProblem({ name: 'b.tar', size: 10 }), /\.zip/);
  assert.match(uploadProblem({ name: 'b.zip', size: maxUpload + 1 }), /larger backups in the app/);
});

test('after a restore 200 is back, 401 and 403 mean the key changed, everything else is waiting', () => {
  assert.equal(restoreVerdict(200), 'ok');
  assert.equal(restoreVerdict(401), 'key');
  assert.equal(restoreVerdict(403), 'key');
  for (const s of [0, 502, 503, 504, 500]) assert.equal(restoreVerdict(s), 'wait', String(s));
});

test('log files and updater log files have their own paths', () => {
  assert.equal(logFilesPath(base), `${base}/log/file`);
  assert.equal(logFilesPath(base, true), `${base}/log/file/update`);
  assert.equal(logFilePath(base, 'a.txt'), `${base}/log/file/a.txt`);
  assert.equal(logFilePath(base, 'a.txt', true), `${base}/log/file/update/a.txt`);
  assert.throws(() => logFilePath(base, '../x', true));
});

test('clearing events, log files and updater logs are the commands of the app', () => {
  assert.deepEqual(clearCall(base, 'events').body, { name: 'ClearLog' });
  assert.deepEqual(clearCall(base, 'files').body, { name: 'DeleteLogFiles' });
  assert.deepEqual(clearCall(base, 'updater').body, { name: 'DeleteUpdateLogFiles' });
});

test('after a restore the app is restarted so that it loads the backup', () => {
  assert.deepEqual(powerCall('sonarr', 'sonarr', 'restart'), { method: 'POST', path: '/api/i/sonarr/api/v3/system/restart' });
  assert.deepEqual(powerCall('p', 'prowlarr', 'shutdown'), { method: 'POST', path: '/api/i/p/api/v1/system/shutdown' });
  assert.equal(resetKeyPath('a b'), '/api/instances/a%20b/resetkey');
});

test('the upload limit is the 10 MB of the proxy and the name must end in .zip', () => {
  assert.equal(maxUpload, 10 * 1024 * 1024);
  assert.match(uploadProblem({ name: 'b.zip.exe', size: 1 }), /\.zip/);
});
