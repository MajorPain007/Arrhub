import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateTimeText } from './format.ts';
import {
  blocklistSorts, defaultBlocklistSort, blocklistPageUrl, blocklistAllUrl, blocklistEpisodesUrl, episodeLabel,
  blocklistTitle, blocklistQuality, blocklistLanguages, blocklistFormats, blocklistDetails, clearText,
  blocklistClearCalls, type BlocklistEntry,
} from './blocklist.ts';

const base = '/api/i/sonarr/api/v3';
const e: BlocklistEntry = { id: 1, sourceTitle: 'Rel', date: '2026-11-21T13:50:23Z' };

test('sorts', () => {
  assert.deepEqual(blocklistSorts('sonarr'), [
    { key: 'date', label: 'Date' }, { key: 'series.sortTitle', label: 'Series' }, { key: 'sourceTitle', label: 'Source Title' },
    { key: 'indexer', label: 'Indexer' }, { key: 'quality', label: 'Quality' }, { key: 'languages', label: 'Languages' },
  ]);
  assert.deepEqual(blocklistSorts('radarr'), [
    { key: 'date', label: 'Date' }, { key: 'movieMetadata.sortTitle', label: 'Movie' }, { key: 'sourceTitle', label: 'Source Title' },
    { key: 'indexer', label: 'Indexer' }, { key: 'quality', label: 'Quality' }, { key: 'languages', label: 'Languages' },
  ]);
  assert.deepEqual(defaultBlocklistSort, { key: 'date', direction: 'descending' });
});

test('urls', () => {
  assert.equal(blocklistPageUrl(base, 2, 'series.sortTitle', 'ascending'), `${base}/blocklist?page=2&pageSize=50&sortKey=series.sortTitle&sortDirection=ascending`);
  assert.equal(blocklistPageUrl(base, 1, 'a b&c', 'descending'), `${base}/blocklist?page=1&pageSize=50&sortKey=a%20b%26c&sortDirection=descending`);
  assert.equal(blocklistAllUrl(base, 3), `${base}/blocklist?page=3&pageSize=1000&sortKey=date&sortDirection=descending`);
});

test('episodes url', () => {
  assert.equal(blocklistEpisodesUrl(base, [{ ...e, episodeIds: [2, 1] }, { ...e, episodeIds: [1, 3] }, e]), `${base}/episode?episodeIds=2&episodeIds=1&episodeIds=3`);
  assert.equal(blocklistEpisodesUrl(base, [e]), '');
  assert.equal(blocklistEpisodesUrl(base, []), '');
});

test('episode label', () => {
  const eps = [{ id: 1, seasonNumber: 1, episodeNumber: 10 }, { id: 2, seasonNumber: 1, episodeNumber: 2 }, { id: 3, seasonNumber: 12, episodeNumber: 1 }];
  assert.equal(episodeLabel([3, 1, 2], eps), 'S01E02, S01E10, S12E01');
  assert.equal(episodeLabel([2, 99], eps), 'S01E02');
  assert.equal(episodeLabel([99], eps), '');
  assert.equal(episodeLabel(undefined, eps), '');
});

test('accessors', () => {
  assert.equal(blocklistTitle({ ...e, series: { title: 'S' } }), 'S');
  assert.equal(blocklistTitle({ ...e, movie: { title: 'M' } }), 'M');
  assert.equal(blocklistTitle(e), '');
  assert.equal(blocklistQuality({ ...e, quality: { quality: { name: 'WEBDL-720p' } } }), 'WEBDL-720p');
  assert.equal(blocklistQuality(e), '');
  assert.equal(blocklistLanguages({ ...e, languages: [{ name: 'English' }, { name: 'German' }] }), 'English, German');
  assert.equal(blocklistLanguages(e), '');
  assert.equal(blocklistFormats({ ...e, customFormats: [{ name: 'x265' }, { name: 'HDR' }] }), 'x265, HDR');
  assert.equal(blocklistFormats(e), '');
});

test('details', () => {
  assert.deepEqual(blocklistDetails({ ...e, indexer: 'Idx', protocol: 'usenet', message: 'm' }), [
    { label: 'Source Title', value: 'Rel' }, { label: 'Indexer', value: 'Idx' }, { label: 'Protocol', value: 'usenet' },
    { label: 'Date', value: dateTimeText('2026-11-21T13:50:23Z') }, { label: 'Message', value: 'm' },
  ]);
  assert.deepEqual(blocklistDetails({ ...e, sourceTitle: '', indexer: '' }), [{ label: 'Date', value: dateTimeText('2026-11-21T13:50:23Z') }]);
});

test('clear texts', () => {
  assert.equal(clearText('TV', 1), '1 release is removed from the blocklist of TV and may be grabbed again.');
  assert.equal(clearText('TV', 12), '12 releases are removed from the blocklist of TV and may be grabbed again.');
});

test('clear calls', () => {
  assert.deepEqual(blocklistClearCalls(base, []), []);
  assert.deepEqual(blocklistClearCalls(base, [1, 2]), [{ method: 'DELETE', path: `${base}/blocklist/bulk`, body: { ids: [1, 2] } }]);
  const ids = Array.from({ length: 1001 }, (_, i) => i + 1);
  const calls = blocklistClearCalls(base, ids);
  assert.deepEqual(calls.map((c) => (c.body as { ids: number[] }).ids.length), [500, 500, 1]);
  assert.equal((calls[2].body as { ids: number[] }).ids[0], 1001);
});

test('a blocklist row links to its series with the first episode, a movie row to its movie', async () => {
  const { blocklistRoute } = await import('./blocklist.ts');
  const base = { id: 1, sourceTitle: 's', date: '2026-11-20T10:00:00Z' };
  assert.deepEqual(blocklistRoute('sonarr', 'tv', { ...base, seriesId: 5, episodeIds: [77, 78] }), { page: 'app', id: 'tv', area: 'library', item: 5, episode: 77 });
  assert.deepEqual(blocklistRoute('sonarr', 'tv', { ...base, seriesId: 5 }), { page: 'app', id: 'tv', area: 'library', item: 5 });
  assert.deepEqual(blocklistRoute('radarr', 'film', { ...base, movieId: 8 }), { page: 'app', id: 'film', area: 'library', item: 8 });
  assert.equal(blocklistRoute('radarr', 'film', base), null);
});
