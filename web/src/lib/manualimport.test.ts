import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changed, judgeCall, manualRows, manualUrl, missing, readRecent, rejudged, removeCall, savedMode, saveCalls, sortManual, spread, type ManualRecord } from './manualimport.ts';

const english = [{ id: 1, name: 'English' }];
const quality = { quality: { id: 7, name: 'Bluray-1080p' }, revision: { version: 1, real: 0, isRepack: false } };
const show = { id: 5, title: 'Show', sortTitle: 'show' };
const two = { id: 12, seasonNumber: 1, episodeNumber: 2, title: 'Two' };

const record = (r: Partial<ManualRecord> = {}): ManualRecord => ({ id: 1, path: '/dl/Show/a.mkv', relativePath: 'a.mkv', size: 10, quality, languages: english, series: show, seasonNumber: 1, episodes: [two], ...r });
const row = (r: Partial<ManualRecord> = {}, choose = true) => manualRows('sonarr', [record(r)], choose)[0];

test('manualUrl asks for a folder, a download, a season or a movie', () => {
  assert.equal(manualUrl('s', { folder: '/dl/My Show' }), '/api/i/s/api/v3/manualimport?folder=%2Fdl%2FMy%20Show&filterExistingFiles=false');
  assert.equal(manualUrl('s', { downloadId: 'AB 1/2' }), '/api/i/s/api/v3/manualimport?downloadId=AB%201%2F2&filterExistingFiles=false');
  assert.equal(manualUrl('s', { seriesId: 5, seasonNumber: 0 }), '/api/i/s/api/v3/manualimport?seriesId=5&seasonNumber=0&filterExistingFiles=false');
  assert.equal(manualUrl('s', { seriesId: 5, seasonNumber: undefined }), '/api/i/s/api/v3/manualimport?seriesId=5&filterExistingFiles=false');
  assert.equal(manualUrl('a b/c', { movieId: 4 }), '/api/i/a%20b%2Fc/api/v3/manualimport?movieId=4&filterExistingFiles=false');
});

test('complete files start selected for an import, none when managing files', () => {
  assert.equal(row().selected, true);
  assert.equal(row({ rejections: [{ reason: 'Sample' }] }).selected, true);
  assert.equal(row({ episodes: [] }).selected, false);
  assert.equal(row({ size: 0 }).selected, false);
  assert.equal(row({}, false).selected, false);
});

test('missing names the first thing that has to be chosen', () => {
  assert.match(missing('sonarr', row({ series: undefined })), /^Series must be chosen/);
  assert.match(missing('sonarr', row({ seasonNumber: undefined })), /^Season must be chosen/);
  assert.match(missing('sonarr', row({ episodes: [] })), /^One or more episodes/);
  assert.match(missing('sonarr', row({ quality: undefined })), /^Quality must be chosen/);
  assert.match(missing('sonarr', row({ languages: [] })), /^Language/);
  assert.equal(missing('sonarr', row()), '');
  assert.equal(missing('radarr', manualRows('radarr', [record({ series: undefined, movie: show, episodes: undefined, seasonNumber: undefined })], true)[0]), '');
});

test('a new series clears season and episodes, a new season the episodes, and the row gets selected', () => {
  const start = row({}, false);
  const item = changed(start, { item: { id: 8, title: 'Other' } });
  assert.deepEqual([item.item?.id, item.season, item.episodes, item.selected], [8, null, [], true]);
  const season = changed(start, { season: 0 });
  assert.deepEqual([season.season, season.episodes], [0, []]);
  assert.deepEqual(changed(start, { releaseGroup: 'NEW' }).episodes, [two]);
  assert.equal(start.selected, false);
});

test('chosen episodes are spread over the files in order', () => {
  const e = (n: number) => ({ id: n, seasonNumber: 1, episodeNumber: n });
  assert.deepEqual(spread(2, [e(3), e(1), e(4), e(2)]).map((x) => x.map((y) => y.id)), [[1, 2], [3, 4]]);
  assert.deepEqual(spread(1, [e(2), e(1)]).map((x) => x.map((y) => y.id)), [[1, 2]]);
});

test('sortManual orders by name, quality weight and size', () => {
  const rows = manualRows('sonarr', [record({ id: 1, relativePath: 'E10.mkv', qualityWeight: 1, size: 5 }), record({ id: 2, relativePath: 'e2.mkv', qualityWeight: 9, size: 7 })], false);
  assert.deepEqual(sortManual(rows, 'name', true).map((r) => r.id), [2, 1]);
  assert.deepEqual(sortManual(rows, 'quality', true).map((r) => r.id), [1, 2]);
  assert.deepEqual(sortManual(rows, 'size', false).map((r) => r.id), [2, 1]);
});

test('judgeCall sends the choices back to the app and rejudged takes over its verdict', () => {
  const r = row({ downloadId: 'D', releaseGroup: 'G', indexerFlags: 3, releaseType: 'singleEpisode' });
  const call = judgeCall('sonarr', 's', [r]);
  assert.deepEqual([call.method, call.path], ['POST', '/api/i/s/api/v3/manualimport']);
  assert.deepEqual(call.body, [{ id: 1, path: r.path, quality, languages: english, releaseGroup: 'G', indexerFlags: 3, downloadId: 'D', seriesId: 5, episodeIds: [12], releaseType: 'singleEpisode', seasonNumber: 1 }]);
  const after = rejudged({ ...r, releaseGroup: 'MINE' }, record({ seasonNumber: 2, episodes: [], rejections: [{ reason: 'No' }], customFormatScore: 9 }));
  assert.deepEqual([after.season, after.episodes, after.rejections, after.score, after.releaseGroup, after.item?.id], [2, [], ['No'], 9, 'MINE', 5]);
  const silent = rejudged(changed(r, { season: 4 }), { id: 1, path: r.path, size: 1 });
  assert.deepEqual([silent.season, silent.releaseGroup, silent.quality], [4, 'G', quality]);
});

test('known files with the same episodes are edited, everything else is imported', () => {
  const kept = changed(row({ id: 1, episodeFileId: 70 }), { releaseGroup: 'NEW' });
  const moved = changed(row({ id: 2, episodeFileId: 71 }), { episodes: [{ ...two, id: 13 }] });
  const fresh = row({ id: 3, folderName: 'Show' });
  const { edit, load } = saveCalls('sonarr', 's', [kept, moved, fresh], 'auto');
  assert.deepEqual([edit?.method, edit?.path], ['PUT', '/api/i/s/api/v3/episodefile/bulk']);
  assert.deepEqual(edit?.body, [{ id: 70, releaseGroup: 'NEW', quality, languages: english, indexerFlags: 0, releaseType: 'unknown' }]);
  const body = load!.body as { name: string; importMode: string; files: Record<string, unknown>[] };
  assert.deepEqual([body.name, body.importMode], ['ManualImport', 'auto']);
  assert.deepEqual(body.files.map((f) => [f.episodeFileId, f.episodeIds, f.folderName]), [[71, [13], undefined], [undefined, [12], 'Show']]);
  assert.deepEqual(saveCalls('sonarr', 's', [fresh], 'move').edit, undefined);
  assert.deepEqual(saveCalls('sonarr', 's', [kept], 'move').load, undefined);
});

test('a radarr import names the movie and nothing about episodes', () => {
  const [film] = manualRows('radarr', [record({ series: undefined, movie: { id: 9, title: 'Film' }, episodes: undefined, seasonNumber: undefined })], true);
  const [file] = (saveCalls('radarr', 'r', [film], 'copy').load!.body as { files: Record<string, unknown>[] }).files;
  assert.equal(file.movieId, 9);
  for (const key of ['seriesId', 'episodeIds', 'releaseType']) assert.equal(key in file, false, key);
});

test('removeCall names the files in the word of the app', () => {
  assert.deepEqual(removeCall('sonarr', 's', [row({ episodeFileId: 70 })]), { method: 'DELETE', path: '/api/i/s/api/v3/episodefile/bulk', body: { episodeFileIds: [70] } });
  assert.deepEqual(removeCall('radarr', 'r', manualRows('radarr', [record({ movieFileId: 4 })], false)), { method: 'DELETE', path: '/api/i/r/api/v3/moviefile/bulk', body: { movieFileIds: [4] } });
});

test('the import mode is remembered, anything else has to be chosen', () => {
  assert.deepEqual(['"move"', '"copy"', '"auto"', 'x', null].map(savedMode), ['move', 'copy', '', '', '']);
});

test('recent folders survive bad data', () => {
  assert.deepEqual(readRecent('{'), []);
  assert.deepEqual(readRecent('[{"folder":"/x","used":"y"},{"folder":1}]'), [{ folder: '/x', used: 'y' }]);
});
