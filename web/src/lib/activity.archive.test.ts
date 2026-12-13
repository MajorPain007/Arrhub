import { test } from 'node:test';
import assert from 'node:assert/strict';
import { archiveShown, historyUrl, purgeDefaults, sabHistoryDelete, sabMarkCompleted, sabPurge, sabRetryAll } from './activity.ts';

const sab = '/api/i/sab/api?output=json&mode=';

test('the archive of a SABnzbd instance is asked with archive=1', () => {
  assert.equal(historyUrl(2, 'sab', '', false, true), '/api/activity/history?page=2&instance=sab&archive=1');
  assert.equal(historyUrl(1, 'sab', 'failed'), '/api/activity/history?page=1&instance=sab&type=failed');
});

test('deleting history entries moves them to the archive unless permanent, several ids are joined by commas', () => {
  assert.deepEqual(sabHistoryDelete('sab', ['a', 'b'], false), { method: 'GET', path: `${sab}history&name=delete&value=a%2Cb&archive=1&del_files=0` });
  assert.deepEqual(sabHistoryDelete('sab', ['a'], true), { method: 'GET', path: `${sab}history&name=delete&value=a&archive=0&del_files=0` });
});

test('purging failed jobs can also delete their files, completed jobs never pass del_files', () => {
  assert.deepEqual(sabPurge('sab', 'failed', true, false), { method: 'GET', path: `${sab}history&name=delete&value=failed&archive=1&del_files=1` });
  assert.deepEqual(sabPurge('sab', 'completed', false, true), { method: 'GET', path: `${sab}history&name=delete&value=completed&archive=0&del_files=0` });
});

test('retry all and mark as completed use the SABnzbd modes of the original', () => {
  assert.deepEqual(sabRetryAll('sab'), { method: 'GET', path: `${sab}retry_all` });
  assert.deepEqual(sabMarkCompleted('sab', ['a', 'b']), { method: 'GET', path: `${sab}history&name=mark_as_completed&value=a%2Cb` });
});

test('purging starts with failed jobs, keeps files and moves to the archive', () => {
  assert.deepEqual(purgeDefaults(), { what: 'failed', deleteFiles: false, permanent: false });
});

test('the archive view belongs to the SABnzbd instance it was chosen on, another instance or all instances show the history again', () => {
  assert.equal(archiveShown('sab', 'sab'), true);
  assert.equal(archiveShown('sab', 'sab2'), false);
  assert.equal(archiveShown('sab', undefined), false);
  assert.equal(archiveShown('', 'sab'), false);
  assert.equal(archiveShown('', undefined), false);
});
