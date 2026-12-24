import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignEpisodes, assignItem, assignSeason, canImport, seasonsOf, selectAll, defaultImportMode, importCall, manualRows, manualUrl, queueDownloads, queueUrl, unassignedRows, type ManualRecord, type ManualRow } from './manualimport.ts';

const Q = { quality: { id: 7, name: 'Bluray-1080p' }, revision: { version: 1 } };
const L = [{ id: 1, name: 'English' }];

function rec(over: Partial<ManualRecord> = {}): ManualRecord {
  return { path: '/dl/a/Show.S01E02.mkv', size: 100, quality: Q, languages: L, releaseGroup: 'GRP', downloadId: 'D1', indexerFlags: 2, releaseType: 'singleEpisode', series: { id: 5, title: 'Show' }, seasonNumber: 1, episodes: [{ id: 11, seasonNumber: 1, episodeNumber: 2 }], rejections: [], ...over };
}

function row(over: Partial<ManualRow> = {}): ManualRow {
  return { path: '/dl/x.mkv', name: 'x.mkv', size: 1, quality: Q, qualityName: 'Bluray-1080p', languages: L, language: 'English', releaseGroup: 'G', downloadId: 'D', indexerFlags: 0, releaseType: 'unknown', itemId: 5, title: 'Show', season: 1, episodeIds: [11], episode: 'S01E02', rejections: [], score: 0, formats: [], selected: true, ...over };
}

test('manualUrl asks for a folder, a download or a title and encodes the value', () => {
  assert.equal(manualUrl('s', { folder: '/dl/My Show' }), '/api/i/s/api/v3/manualimport?folder=%2Fdl%2FMy%20Show');
  assert.equal(manualUrl('s', { downloadId: 'AB 1/2' }), '/api/i/s/api/v3/manualimport?downloadId=AB%201%2F2');
  assert.equal(manualUrl('s', { seriesId: 5 }), '/api/i/s/api/v3/manualimport?seriesId=5');
  assert.equal(manualUrl('r', { movieId: 4 }), '/api/i/r/api/v3/manualimport?movieId=4');
  assert.equal(manualUrl('a b/c', { folder: '/x' }), '/api/i/a%20b%2Fc/api/v3/manualimport?folder=%2Fx');
});

test('queueUrl lists the whole queue and encodes the instance', () => {
  assert.equal(queueUrl('s'), '/api/i/s/api/v3/queue?pageSize=1000');
  assert.equal(queueUrl('a b/c'), '/api/i/a%20b%2Fc/api/v3/queue?pageSize=1000');
});

test('queueDownloads keeps one entry per download id in first-seen order', () => {
  assert.deepEqual(
    queueDownloads([
      { downloadId: 'B', title: 'b1' },
      { downloadId: 'A', title: 'a1' },
      { downloadId: 'B', title: 'b2' },
      { title: 'none' },
      { downloadId: '', title: 'empty' },
    ]),
    [{ id: 'B', title: 'b1' }, { id: 'A', title: 'a1' }],
  );
  assert.deepEqual(queueDownloads([]), []);
});

test('manualRows of an empty list is empty', () => {
  assert.deepEqual(manualRows('sonarr', []), []);
});

test('manualRows maps a recognised sonarr file', () => {
  const [r] = manualRows('sonarr', [rec()]);
  assert.deepEqual(r, { path: '/dl/a/Show.S01E02.mkv', name: 'Show.S01E02.mkv', size: 100, quality: Q, qualityName: 'Bluray-1080p', languages: L, language: 'English', releaseGroup: 'GRP', downloadId: 'D1', indexerFlags: 2, releaseType: 'singleEpisode', itemId: 5, title: 'Show', season: 1, episodeIds: [11], episode: 'S01E02', rejections: [], score: 0, formats: [], selected: true });
  assert.equal(r.quality, Q);
  assert.equal(r.languages, L);
});

test('manualRows maps a radarr file from movie and ignores episodes', () => {
  const [r] = manualRows('radarr', [rec({ series: undefined, movie: { id: 9, title: 'Film' }, episodes: [{ id: 1, seasonNumber: 1, episodeNumber: 1 }] })]);
  assert.equal(r.itemId, 9);
  assert.equal(r.title, 'Film');
  assert.deepEqual(r.episodeIds, []);
  assert.equal(r.episode, '');
  assert.equal(r.selected, true);
});

test('manualRows keeps the input order', () => {
  const rows = manualRows('sonarr', [rec({ path: '/b.mkv' }), rec({ path: '/a.mkv' }), rec({ path: '/c.mkv' })]);
  assert.deepEqual(rows.map((r) => r.path), ['/b.mkv', '/a.mkv', '/c.mkv']);
});

test('manualRows takes the file name from unix and windows paths', () => {
  const rows = manualRows('sonarr', [rec({ path: 'C:\\Downloads\\Show\\ep.mkv' }), rec({ path: '/a/b/c.mkv' }), rec({ path: 'plain.mkv' })]);
  assert.deepEqual(rows.map((r) => r.name), ['ep.mkv', 'c.mkv', 'plain.mkv']);
});

test('manualRows sorts several episodes by season and number', () => {
  const [r] = manualRows('sonarr', [rec({ episodes: [{ id: 3, seasonNumber: 2, episodeNumber: 1 }, { id: 2, seasonNumber: 1, episodeNumber: 10 }, { id: 1, seasonNumber: 1, episodeNumber: 2 }] })]);
  assert.equal(r.episode, 'S01E02, S01E10, S02E01');
  assert.deepEqual(r.episodeIds, [3, 2, 1]);
});

test('manualRows joins several language names', () => {
  const [r] = manualRows('sonarr', [rec({ languages: [{ id: 1, name: 'English' }, { id: 4, name: 'German' }] })]);
  assert.equal(r.language, 'English, German');
});

test('manualRows fills in defaults for missing fields', () => {
  const [r] = manualRows('sonarr', [{ path: '/x/y.mkv', size: 5 }]);
  assert.deepEqual(r, { path: '/x/y.mkv', name: 'y.mkv', size: 5, quality: undefined, qualityName: 'Unknown', languages: [], language: '', releaseGroup: '', downloadId: '', indexerFlags: 0, releaseType: 'unknown', itemId: 0, title: '', season: null, episodeIds: [], episode: '', rejections: [], score: 0, formats: [], selected: false });
});

test('manualRows uses Unknown when the quality has no name', () => {
  const [r] = manualRows('radarr', [rec({ quality: {} })]);
  assert.equal(r.qualityName, 'Unknown');
});

test('a rejection keeps the file from being selected but lists the reason', () => {
  const [r] = manualRows('sonarr', [rec({ rejections: [{ reason: 'Not an upgrade', type: 'permanent' }, { reason: 'Sample', type: 'permanent' }] })]);
  assert.deepEqual(r.rejections, ['Not an upgrade', 'Sample']);
  assert.equal(r.selected, false);
  assert.equal(canImport('sonarr', r), true);
});

test('an unassigned file is not selected', () => {
  const [a] = manualRows('sonarr', [rec({ series: undefined, episodes: [] })]);
  const [b] = manualRows('radarr', [rec({ series: undefined, movie: undefined })]);
  assert.equal(a.selected, false);
  assert.equal(a.itemId, 0);
  assert.equal(b.selected, false);
});

test('canImport needs an episode for sonarr and only an item for radarr', () => {
  assert.equal(canImport('sonarr', row()), true);
  assert.equal(canImport('sonarr', row({ episodeIds: [] })), false);
  assert.equal(canImport('sonarr', row({ itemId: 0 })), false);
  assert.equal(canImport('radarr', row({ episodeIds: [] })), true);
  assert.equal(canImport('radarr', row({ itemId: 0 })), false);
});

test('assignItem swaps the item, clears the episodes and unselects, leaving the original alone', () => {
  const orig = row();
  const copy = JSON.stringify(orig);
  const r = assignItem(orig, { id: 8, title: 'Other' });
  assert.equal(r.itemId, 8);
  assert.equal(r.title, 'Other');
  assert.deepEqual(r.episodeIds, []);
  assert.equal(r.episode, '');
  assert.equal(r.selected, false);
  assert.equal(r.path, orig.path);
  assert.equal(JSON.stringify(orig), copy);
  assert.notEqual(r, orig);
});

test('assignEpisodes sets ids and text and selects, or unselects when empty', () => {
  const orig = row({ episodeIds: [], episode: '', selected: false });
  const r = assignEpisodes(orig, [{ id: 3, seasonNumber: 2, episodeNumber: 1 }, { id: 1, seasonNumber: 1, episodeNumber: 9 }]);
  assert.deepEqual(r.episodeIds, [3, 1]);
  assert.equal(r.episode, 'S01E09, S02E01');
  assert.equal(r.selected, true);
  assert.deepEqual(orig.episodeIds, []);
  const none = assignEpisodes(row(), []);
  assert.deepEqual(none.episodeIds, []);
  assert.equal(none.episode, '');
  assert.equal(none.selected, false);
});

test('importCall posts a sonarr ManualImport command with the changed assignment', () => {
  const changed = assignEpisodes(assignItem(row({ path: '/dl/a.mkv', releaseGroup: 'G', downloadId: 'D', indexerFlags: 3, releaseType: 'singleEpisode' }), { id: 8, title: 'Other' }), [{ id: 21, seasonNumber: 3, episodeNumber: 4 }]);
  const other = row({ path: '/dl/b.mkv', itemId: 5, episodeIds: [11, 12] });
  const call = importCall('sonarr', 's 1', [changed, other], 'move');
  assert.deepEqual(call, {
    method: 'POST',
    path: '/api/i/s%201/api/v3/command',
    body: {
      name: 'ManualImport',
      files: [
        { path: '/dl/a.mkv', seriesId: 8, episodeIds: [21], quality: Q, languages: L, releaseGroup: 'G', downloadId: 'D', indexerFlags: 3, releaseType: 'singleEpisode' },
        { path: '/dl/b.mkv', seriesId: 5, episodeIds: [11, 12], quality: Q, languages: L, releaseGroup: 'G', downloadId: 'D', indexerFlags: 0, releaseType: 'unknown' },
      ],
      importMode: 'move',
    },
  });
});

test('importCall posts a radarr command without episode fields and passes copy through', () => {
  const call = importCall('radarr', 'r', [row({ path: '/dl/m.mkv', itemId: 9, episodeIds: [], releaseType: 'unknown', indexerFlags: 1 })], 'copy');
  assert.deepEqual(call, {
    method: 'POST',
    path: '/api/i/r/api/v3/command',
    body: {
      name: 'ManualImport',
      files: [{ path: '/dl/m.mkv', movieId: 9, quality: Q, languages: L, releaseGroup: 'G', downloadId: 'D', indexerFlags: 1 }],
      importMode: 'copy',
    },
  });
});

test('importCall sends every row it is given and no delete flag', () => {
  const rows = [row({ path: '/1' }), row({ path: '/2', selected: false }), row({ path: '/3' })];
  const body = importCall('sonarr', 's', rows, 'move').body as Record<string, unknown>;
  assert.deepEqual((body.files as { path: string }[]).map((f) => f.path), ['/1', '/2', '/3']);
  assert.deepEqual(Object.keys(body).sort(), ['files', 'importMode', 'name']);
  assert.equal(JSON.stringify(body).includes('delete'), false);
  assert.deepEqual((importCall('radarr', 'r', [], 'copy').body as { files: unknown[] }).files, []);
});

test('manual import copies by default and never moves', () => {
  assert.equal(defaultImportMode(), 'copy');
});

test('manualRows carries the custom format score and names of the file', () => {
  const [row] = manualRows('sonarr', [rec({ customFormatScore: 35, customFormats: [{ id: 1, name: 'WEB Tier 01' }, { id: 2, name: 'German DL' }, {}] })]);
  assert.equal(row.score, 35);
  assert.deepEqual(row.formats.map((f) => f.name), ['German DL', 'WEB Tier 01']);
  const [plain] = manualRows('radarr', [rec({ movie: { id: 1, title: 'M' } })]);
  assert.equal(plain.score, 0);
  assert.deepEqual(plain.formats, []);
});

test('manualRows takes the season from Sonarr, else from the first episode, and none for Radarr', () => {
  assert.equal(manualRows('sonarr', [rec({ seasonNumber: 3 })])[0].season, 3);
  assert.equal(manualRows('sonarr', [rec({ seasonNumber: undefined })])[0].season, 1);
  assert.equal(manualRows('sonarr', [rec({ seasonNumber: undefined, episodes: [] })])[0].season, null);
  assert.equal(manualRows('radarr', [rec({ series: undefined, movie: { id: 9, title: 'Film' } })])[0].season, null);
});

test('assignSeason keeps the series, clears the episodes and unselects; assignItem clears the season', () => {
  const [orig] = manualRows('sonarr', [rec()]);
  const r = assignSeason(orig, 0);
  assert.deepEqual([r.itemId, r.season, r.episodeIds, r.episode, r.selected], [5, 0, [], '', false]);
  assert.equal(orig.season, 1);
  assert.equal(assignItem(orig, { id: 8, title: 'Other' }).season, null);
  assert.equal(assignEpisodes(assignSeason(orig, null), [{ id: 4, seasonNumber: 2, episodeNumber: 1 }]).season, 2);
});

test('seasonsOf lists each season once, newest first, specials last', () => {
  assert.deepEqual(seasonsOf([{ seasonNumber: 1 }, { seasonNumber: 0 }, { seasonNumber: 2 }, { seasonNumber: 1 }]), [2, 1, 0]);
});

test('selectAll marks only importable rows and clears all', () => {
  const rows = manualRows('sonarr', [rec({ path: '/a.mkv' }), rec({ path: '/b.mkv', episodes: [] }), rec({ path: '/c.mkv', rejections: [{ reason: 'x', type: 'permanent' }] })]);
  assert.deepEqual(selectAll('sonarr', rows, true).map((r) => r.selected), [true, false, true]);
  assert.deepEqual(selectAll('sonarr', rows, false).map((r) => r.selected), [false, false, false]);
});

test('importCall passes auto through so the app decides like its own queue import', () => {
  assert.equal((importCall('sonarr', 's', [row()], 'auto').body as { importMode: string }).importMode, 'auto');
});

test('files of a title that already belong to it are left out and nothing is chosen beforehand', () => {
  const movie = { id: 4, title: 'Dune' };
  const rows = unassignedRows('radarr', [{ path: '/m/a.mkv', size: 1, movie, movieFileId: 7 }, { path: '/m/b.mkv', size: 1, movie, movieFileId: 0 }, { path: '/m/c.mkv', size: 1, movie }]);
  assert.deepEqual(rows.map((r) => [r.path, r.itemId, r.selected]), [['/m/b.mkv', 4, false], ['/m/c.mkv', 4, false]]);
  assert.deepEqual(unassignedRows('sonarr', [{ path: '/s/a.mkv', size: 1, series: { id: 1, title: 'X' }, episodeFileId: 3 }]), []);
});
