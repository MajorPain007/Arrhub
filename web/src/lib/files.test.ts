import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deleteFileCall, filesUrl, renameCall, renameRows, renameUrl, type FileRecord, type RenameRecord } from './files.ts';

test('file list URL asks Sonarr for episode files of the series', () => {
  assert.equal(filesUrl('sonarr', 's', 7), '/api/i/s/api/v3/episodefile?seriesId=7');
});

test('file list URL asks Radarr for movie files of the movie', () => {
  assert.equal(filesUrl('radarr', 'r', 5), '/api/i/r/api/v3/moviefile?movieId=5');
});

test('instance ids with special characters are encoded in every URL and call', () => {
  assert.equal(filesUrl('sonarr', 'a b/c', 1), '/api/i/a%20b%2Fc/api/v3/episodefile?seriesId=1');
  assert.equal(renameUrl('radarr', 'a b/c', 1), '/api/i/a%20b%2Fc/api/v3/rename?movieId=1');
  assert.equal(deleteFileCall('sonarr', 'a b/c', 1).path, '/api/i/a%20b%2Fc/api/v3/episodefile/1');
  assert.equal(renameCall('radarr', 'a b/c', 1, [2]).path, '/api/i/a%20b%2Fc/api/v3/command');
});

test('deleting a Sonarr file is a DELETE on the episodefile without body', () => {
  assert.deepEqual(deleteFileCall('sonarr', 's', 42), { method: 'DELETE', path: '/api/i/s/api/v3/episodefile/42' });
});

test('deleting a Radarr file is a DELETE on the moviefile without body', () => {
  assert.deepEqual(deleteFileCall('radarr', 'r', 42), { method: 'DELETE', path: '/api/i/r/api/v3/moviefile/42' });
});

test('rename preview URL uses seriesId for Sonarr and movieId for Radarr', () => {
  assert.equal(renameUrl('sonarr', 's', 7), '/api/i/s/api/v3/rename?seriesId=7');
  assert.equal(renameUrl('radarr', 'r', 5), '/api/i/r/api/v3/rename?movieId=5');
});

test('Sonarr rename rows show old and new path per episode file', () => {
  const raw: RenameRecord[] = [{ episodeFileId: 11, existingPath: 'Season 1/old.mkv', newPath: 'Season 1/new.mkv' }];
  assert.deepEqual(renameRows('sonarr', raw), [{ fileId: 11, before: 'Season 1/old.mkv', after: 'Season 1/new.mkv' }]);
});

test('Radarr rename rows use the movie file id', () => {
  const raw: RenameRecord[] = [{ movieFileId: 12, existingPath: 'old.mkv', newPath: 'new.mkv' }];
  assert.deepEqual(renameRows('radarr', raw), [{ fileId: 12, before: 'old.mkv', after: 'new.mkv' }]);
});

test('rename rows drop entries whose paths are identical and keep input order', () => {
  const raw: RenameRecord[] = [
    { episodeFileId: 3, existingPath: 'c', newPath: 'c2' },
    { episodeFileId: 1, existingPath: 'same', newPath: 'same' },
    { episodeFileId: 2, existingPath: 'a', newPath: 'a2' },
  ];
  assert.deepEqual(renameRows('sonarr', raw).map((r) => r.fileId), [3, 2]);
});

test('rename rows of an empty list are empty', () => {
  assert.deepEqual(renameRows('sonarr', []), []);
  assert.deepEqual(renameRows('radarr', []), []);
});

test('Sonarr rename command carries seriesId and the chosen file ids', () => {
  assert.deepEqual(renameCall('sonarr', 's', 7, [11, 12]), { method: 'POST', path: '/api/i/s/api/v3/command', body: { name: 'RenameFiles', seriesId: 7, files: [11, 12] } });
});

test('Radarr rename command carries movieId and the chosen file ids', () => {
  assert.deepEqual(renameCall('radarr', 'r', 5, [9]), { method: 'POST', path: '/api/i/r/api/v3/command', body: { name: 'RenameFiles', movieId: 5, files: [9] } });
});
