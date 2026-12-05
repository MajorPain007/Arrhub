import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deleteFileCall, filesUrl, fileRows, renameCall, renameRows, renameUrl, type FileRecord, type RenameRecord } from './files.ts';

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

test('file rows map name, path, quality, language and size', () => {
  const raw: FileRecord[] = [{ id: 3, relativePath: 'Season 1/a.mkv', path: '/tv/X/Season 1/a.mkv', size: 1234, quality: { quality: { name: 'WEBDL-1080p' } }, languages: [{ name: 'English' }] }];
  assert.deepEqual(fileRows(raw), [{ id: 3, name: 'Season 1/a.mkv', path: '/tv/X/Season 1/a.mkv', episode: '', quality: 'WEBDL-1080p', languages: 'English', releaseGroup: '', size: 1234, score: 0, formats: [], record: raw[0] }]);
});

test('file rows fall back to Unknown quality and empty language when missing', () => {
  const raw: FileRecord[] = [
    { id: 1, relativePath: 'a.mkv', path: '/m/a.mkv', size: 0 },
    { id: 2, relativePath: 'b.mkv', path: '/m/b.mkv', size: 1, quality: {}, languages: [] },
    { id: 3, relativePath: 'c.mkv', path: '/m/c.mkv', size: 1, quality: { quality: {} }, languages: [{}] },
  ];
  const rows = fileRows(raw);
  assert.deepEqual(rows.map((r) => r.quality), ['Unknown', 'Unknown', 'Unknown']);
  assert.deepEqual(rows.slice(0, 2).map((r) => r.languages), ['', '']);
});

test('file rows join several languages with a comma and a space', () => {
  const raw: FileRecord[] = [{ id: 1, relativePath: 'a.mkv', path: '/m/a.mkv', size: 1, languages: [{ name: 'English' }, { name: 'German' }, { name: 'French' }] }];
  assert.equal(fileRows(raw)[0].languages, 'English, German, French');
});

test('file rows are sorted by name with numbers compared numerically', () => {
  const mk = (id: number, relativePath: string): FileRecord => ({ id, relativePath, path: `/tv/${relativePath}`, size: 1 });
  const rows = fileRows([mk(1, 'Season 10/e1.mkv'), mk(2, 'Season 2/e2.mkv'), mk(3, 'Season 2/e1.mkv'), mk(4, 'Season 1/e1.mkv')]);
  assert.deepEqual(rows.map((r) => r.name), ['Season 1/e1.mkv', 'Season 2/e1.mkv', 'Season 2/e2.mkv', 'Season 10/e1.mkv']);
});

test('file rows do not change the input array', () => {
  const raw: FileRecord[] = [{ id: 1, relativePath: 'b.mkv', path: '/m/b.mkv', size: 1 }, { id: 2, relativePath: 'a.mkv', path: '/m/a.mkv', size: 2 }];
  const copy = structuredClone(raw);
  fileRows(raw);
  assert.deepEqual(raw, copy);
});

test('file rows of an empty list are empty', () => {
  assert.deepEqual(fileRows([]), []);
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
