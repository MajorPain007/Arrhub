import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileRows, bulkFilesCall, qualityChoices, languageChoices, type FileRecord } from './files.ts';

const rec = (o: Partial<FileRecord> & { id: number }): FileRecord => ({ seasonNumber: 1, relativePath: `f${o.id}.mkv`, path: `/tv/f${o.id}.mkv`, size: 100, ...o });
const eps = [
  { id: 1, seasonNumber: 1, episodeNumber: 1, title: 'Pilot', episodeFileId: 10 },
  { id: 2, seasonNumber: 1, episodeNumber: 2, title: 'Second', episodeFileId: 10 },
  { id: 3, seasonNumber: 1, episodeNumber: 3, title: 'Third', episodeFileId: 11 },
];

test('fileRows adds the episode label from the episode list', () => {
  const rows = fileRows([rec({ id: 11 })], undefined, eps);
  assert.equal(rows[0].episode, 'S01E03 Third');
});

test('several episodes of one file are listed without titles', () => {
  assert.equal(fileRows([rec({ id: 10 })], undefined, eps)[0].episode, 'S01E01, S01E02');
});

test('without a match or without episodes the label is empty', () => {
  assert.equal(fileRows([rec({ id: 99 })], undefined, eps)[0].episode, '');
  assert.equal(fileRows([rec({ id: 10 })])[0].episode, '');
});

test('release group, languages and quality columns', () => {
  const [r] = fileRows([rec({ id: 1, releaseGroup: 'GRP', languages: [{ name: 'English' }, { name: 'German' }], quality: { quality: { name: 'WEBDL-1080p' } } })]);
  assert.equal(r.releaseGroup, 'GRP');
  assert.equal(r.languages, 'English, German');
  assert.equal(r.quality, 'WEBDL-1080p');
  const [e] = fileRows([rec({ id: 2 })]);
  assert.equal(e.releaseGroup, '');
  assert.equal(e.languages, '');
  assert.equal(e.quality, 'Unknown');
});

test('rows stay sorted by name and keep the original record', () => {
  const a = rec({ id: 1, relativePath: 'b10.mkv' });
  const b = rec({ id: 2, relativePath: 'b2.mkv' });
  const rows = fileRows([a, b]);
  assert.deepEqual(rows.map((r) => r.id), [2, 1]);
  assert.equal(rows[0].record, b);
  assert.equal(rows[1].record, a);
});

test('season filter still works with episodes', () => {
  const rows = fileRows([rec({ id: 1, seasonNumber: 1 }), rec({ id: 2, seasonNumber: 2 })], 2, eps);
  assert.deepEqual(rows.map((r) => r.id), [2]);
});

const q1 = { quality: { id: 7, name: 'Bluray-1080p', source: 'bluray', resolution: 1080 }, revision: { version: 1, real: 0, isRepack: false } };

test('bulkFilesCall targets the bulk endpoint per type', () => {
  const r = [rec({ id: 1 })];
  assert.deepEqual(bulkFilesCall('sonarr', 'sonarr', r, { releaseGroup: 'X' }).path, '/api/i/sonarr/api/v3/episodefile/bulk');
  const c = bulkFilesCall('radarr', 'radarr-4k', r, { releaseGroup: 'X' });
  assert.equal(c.method, 'PUT');
  assert.equal(c.path, '/api/i/radarr-4k/api/v3/moviefile/bulk');
});

test('bulkFilesCall replaces only the set fields and keeps the rest', () => {
  const r = [rec({ id: 1, releaseGroup: 'OLD', languages: [{ id: 1, name: 'English' }], quality: { quality: { id: 3, name: 'x' } } }), rec({ id: 2 })];
  const body = bulkFilesCall('sonarr', 's', r, { quality: q1 }).body as FileRecord[];
  assert.equal(body.length, 2);
  assert.deepEqual(body[0].quality, q1);
  assert.equal(body[0].releaseGroup, 'OLD');
  assert.deepEqual(body[0].languages, [{ id: 1, name: 'English' }]);
  assert.equal(body[0].path, '/tv/f1.mkv');
  assert.equal(body[0].size, 100);
  assert.equal(body[1].id, 2);
  assert.deepEqual(body[1].quality, q1);
  assert.equal(body[1].releaseGroup, undefined);
});

test('an empty release group is a valid value', () => {
  const body = bulkFilesCall('radarr', 'r', [rec({ id: 1, releaseGroup: 'OLD' })], { releaseGroup: '' }).body as FileRecord[];
  assert.equal(body[0].releaseGroup, '');
});

test('languages can be replaced', () => {
  const body = bulkFilesCall('radarr', 'r', [rec({ id: 1, languages: [{ id: 1, name: 'English' }] })], { languages: [{ id: 4, name: 'German' }] }).body as FileRecord[];
  assert.deepEqual(body[0].languages, [{ id: 4, name: 'German' }]);
});

test('bulkFilesCall does not mutate its input', () => {
  const r = [rec({ id: 1, releaseGroup: 'OLD' })];
  const copy = structuredClone(r);
  bulkFilesCall('sonarr', 's', r, { releaseGroup: 'NEW', quality: q1 });
  assert.deepEqual(r, copy);
});

test('bulkFilesCall throws on empty edit or records', () => {
  assert.throws(() => bulkFilesCall('sonarr', 's', [rec({ id: 1 })], {}), /Nothing to change/);
  assert.throws(() => bulkFilesCall('sonarr', 's', [], { releaseGroup: 'X' }), /Nothing to change/);
});

test('qualityChoices wraps each definition once in order', () => {
  const a = { quality: { id: 3, name: 'WEBDL-1080p', source: 'web', resolution: 1080 } };
  const b = { quality: { id: 7, name: 'Bluray-1080p', source: 'bluray', resolution: 1080 } };
  const out = qualityChoices([a, b, { quality: { ...a.quality } }]);
  assert.deepEqual(out, [
    { key: '3', label: 'WEBDL-1080p', value: { quality: a.quality, revision: { version: 1, real: 0, isRepack: false } } },
    { key: '7', label: 'Bluray-1080p', value: { quality: b.quality, revision: { version: 1, real: 0, isRepack: false } } },
  ]);
});

test('languageChoices sorts by name and puts Unknown and Any last', () => {
  const out = languageChoices([
    { id: 0, name: 'Unknown' },
    { id: 4, name: 'German' },
    { id: -1, name: 'Any' },
    { id: 1, name: 'English' },
    { id: 2, name: 'French' },
  ]);
  assert.deepEqual(out.map((l) => l.name), ['English', 'French', 'German', 'Any', 'Unknown']);
});

test('languageChoices drops other entries with id <= 0 and Unknown with -1 stays last', () => {
  const out = languageChoices([{ id: -1, name: 'Unknown' }, { id: 0, name: 'Weird' }, { id: -5, name: 'Bad' }, { id: 3, name: 'Spanish' }]);
  assert.deepEqual(out.map((l) => l.name), ['Spanish', 'Unknown']);
});
