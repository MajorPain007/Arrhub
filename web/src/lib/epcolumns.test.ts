import { test } from 'node:test';
import assert from 'node:assert/strict';
import { episodeCell, episodeColumns, episodeColumnsKey, storedEpisodeColumns, toggleEpisodeColumn } from './epcolumns.ts';
import type { Episode } from './detail.ts';

const ep = (o: Partial<Episode> = {}): Episode => ({ id: 1, seasonNumber: 1, episodeNumber: 1, title: 'T', hasFile: false, monitored: true, ...o });
const withFile = (file: NonNullable<Episode['episodeFile']>, o: Partial<Episode> = {}): Episode => ep({ hasFile: true, episodeFile: file, ...o });
const keys = episodeColumns.map((c) => c.key);

test('the columns come in the agreed order with their labels', () => {
  assert.deepEqual(episodeColumns, [
    { key: 'absolute', label: 'Absolute #' },
    { key: 'path', label: 'Path' },
    { key: 'relativePath', label: 'Relative Path' },
    { key: 'runtime', label: 'Runtime' },
    { key: 'languages', label: 'Languages' },
    { key: 'audio', label: 'Audio' },
    { key: 'video', label: 'Video' },
    { key: 'dynamicRange', label: 'Video Dynamic Range' },
    { key: 'audioLanguages', label: 'Audio Languages' },
    { key: 'subtitles', label: 'Subtitles' },
    { key: 'size', label: 'Size' },
    { key: 'releaseGroup', label: 'Release Group' },
    { key: 'formats', label: 'Formats' },
    { key: 'score', label: 'Score' },
    { key: 'indexerFlags', label: 'Indexer Flags' },
  ]);
});

test('the choice is stored under arrhub.episode.columns', () => {
  assert.equal(episodeColumnsKey, 'arrhub.episode.columns');
});

test('a stored list is read back in column order', () => {
  assert.deepEqual(storedEpisodeColumns('["score","size","absolute"]'), ['absolute', 'size', 'score']);
  assert.deepEqual(storedEpisodeColumns('["indexerFlags","size","path","dynamicRange"]'), ['path', 'dynamicRange', 'size', 'indexerFlags']);
  assert.deepEqual(storedEpisodeColumns(JSON.stringify(keys)), keys);
  assert.deepEqual(storedEpisodeColumns('[]'), []);
});

test('unknown keys and duplicates are dropped', () => {
  assert.deepEqual(storedEpisodeColumns('["size","bogus","size","audio","audio"]'), ['audio', 'size']);
  assert.deepEqual(storedEpisodeColumns('["bogus"]'), []);
  assert.deepEqual(storedEpisodeColumns('[1,null,"size",{}]'), ['size']);
});

test('nothing stored, broken json or a non-array give an empty list', () => {
  assert.deepEqual(storedEpisodeColumns(null), []);
  assert.deepEqual(storedEpisodeColumns(''), []);
  assert.deepEqual(storedEpisodeColumns('{not json'), []);
  assert.deepEqual(storedEpisodeColumns('"size"'), []);
  assert.deepEqual(storedEpisodeColumns('{"size":true}'), []);
  assert.deepEqual(storedEpisodeColumns('42'), []);
  assert.deepEqual(storedEpisodeColumns('null'), []);
});

test('toggling turns a column on in column order and off again', () => {
  assert.deepEqual(toggleEpisodeColumn([], 'size'), ['size']);
  assert.deepEqual(toggleEpisodeColumn(['score'], 'absolute'), ['absolute', 'score']);
  assert.deepEqual(toggleEpisodeColumn(['absolute', 'score'], 'audio'), ['absolute', 'audio', 'score']);
  assert.deepEqual(toggleEpisodeColumn(['absolute', 'size'], 'size'), ['absolute']);
  assert.deepEqual(toggleEpisodeColumn(['size'], 'size'), []);
});

test('toggling an out-of-order list still returns column order', () => {
  assert.deepEqual(toggleEpisodeColumn(['score', 'size'], 'runtime'), ['runtime', 'size', 'score']);
  assert.deepEqual(toggleEpisodeColumn(['score', 'size'], 'relativePath'), ['relativePath', 'size', 'score']);
});

test('toggling an unknown key changes nothing', () => {
  assert.deepEqual(toggleEpisodeColumn(['size'], 'bogus'), ['size']);
  assert.deepEqual(toggleEpisodeColumn([], ''), []);
});

test('toggling does not change its input', () => {
  const list = ['score', 'size'];
  toggleEpisodeColumn(list, 'runtime');
  toggleEpisodeColumn(list, 'size');
  assert.deepEqual(list, ['score', 'size']);
});

test('absolute number is shown as text and empty when missing', () => {
  assert.equal(episodeCell('absolute', ep({ absoluteEpisodeNumber: 42 })), '42');
  assert.equal(episodeCell('absolute', ep()), '');
});

test('runtime uses the minutes format and is empty when missing or zero', () => {
  assert.equal(episodeCell('runtime', ep({ runtime: 45 })), '45 Minutes');
  assert.equal(episodeCell('runtime', ep({ runtime: 1 })), '1 Minute');
  assert.equal(episodeCell('runtime', ep({ runtime: 65 })), '1h 5m');
  assert.equal(episodeCell('runtime', ep({ runtime: 0 })), '');
  assert.equal(episodeCell('runtime', ep()), '');
});

test('size comes from the file and is empty without one', () => {
  assert.equal(episodeCell('size', withFile({ size: 1073741824 })), '1.0 GB');
  assert.equal(episodeCell('size', ep()), '');
});

test('languages are joined with a comma', () => {
  assert.equal(episodeCell('languages', withFile({ languages: [{ name: 'English' }, { name: 'German' }] })), 'English, German');
  assert.equal(episodeCell('languages', withFile({ languages: [{ name: 'English' }] })), 'English');
  assert.equal(episodeCell('languages', withFile({})), '');
});

test('audio is codec and channels without missing parts', () => {
  assert.equal(episodeCell('audio', withFile({ mediaInfo: { audioCodec: 'EAC3', audioChannels: 5.1 } })), 'EAC3 5.1');
  assert.equal(episodeCell('audio', withFile({ mediaInfo: { audioCodec: 'AAC' } })), 'AAC');
  assert.equal(episodeCell('audio', withFile({ mediaInfo: { audioChannels: 2 } })), '2');
  assert.equal(episodeCell('audio', withFile({ mediaInfo: {} })), '');
  assert.equal(episodeCell('audio', withFile({})), '');
});

test('video is the codec only', () => {
  assert.equal(episodeCell('video', withFile({ mediaInfo: { videoCodec: 'x265', videoDynamicRangeType: 'HDR10', videoDynamicRange: 'HDR' } })), 'x265');
  assert.equal(episodeCell('video', withFile({ mediaInfo: { videoDynamicRangeType: 'DV' } })), '');
  assert.equal(episodeCell('video', withFile({ mediaInfo: {} })), '');
});

test('dynamic range is the type, else the range', () => {
  assert.equal(episodeCell('dynamicRange', withFile({ mediaInfo: { videoCodec: 'x265', videoDynamicRangeType: 'HDR10', videoDynamicRange: 'HDR' } })), 'HDR10');
  assert.equal(episodeCell('dynamicRange', withFile({ mediaInfo: { videoDynamicRange: 'HDR' } })), 'HDR');
  assert.equal(episodeCell('dynamicRange', withFile({ mediaInfo: { videoCodec: 'h264' } })), '');
  assert.equal(episodeCell('dynamicRange', withFile({})), '');
});

test('path and relative path come from the file', () => {
  const f = { path: '/tv/Show/Season 01/Show - S01E01.mkv', relativePath: 'Season 01/Show - S01E01.mkv' };
  assert.equal(episodeCell('path', withFile(f)), '/tv/Show/Season 01/Show - S01E01.mkv');
  assert.equal(episodeCell('relativePath', withFile(f)), 'Season 01/Show - S01E01.mkv');
  assert.equal(episodeCell('path', withFile({})), '');
  assert.equal(episodeCell('relativePath', withFile({})), '');
});

test('release group comes from the file', () => {
  assert.equal(episodeCell('releaseGroup', withFile({ releaseGroup: 'NTb' })), 'NTb');
  assert.equal(episodeCell('releaseGroup', withFile({})), '');
});

test('indexer flags are named like the app', () => {
  assert.equal(episodeCell('indexerFlags', withFile({ indexerFlags: 1 })), 'Freeleech');
  assert.equal(episodeCell('indexerFlags', withFile({ indexerFlags: 8 | 16 })), 'Internal, Scene');
  assert.equal(episodeCell('indexerFlags', withFile({ indexerFlags: 2 | 4 | 32 | 64 | 128 })), 'Halfleech, DoubleUpload, Freeleech75, Freeleech25, Nuked');
  assert.equal(episodeCell('indexerFlags', withFile({ indexerFlags: 256 })), '');
  assert.equal(episodeCell('indexerFlags', withFile({ indexerFlags: 0 })), '');
  assert.equal(episodeCell('indexerFlags', withFile({})), '');
});

test('audio languages are named once each, und is unknown, odd codes stay', () => {
  assert.equal(episodeCell('audioLanguages', withFile({ mediaInfo: { audioLanguages: 'eng/ger/eng' } })), 'English, German');
  assert.equal(episodeCell('audioLanguages', withFile({ mediaInfo: { audioLanguages: 'jpn/und' } })), 'Japanese, Unknown');
  assert.equal(episodeCell('audioLanguages', withFile({ mediaInfo: { audioLanguages: 'pt_BR' } })), 'Portuguese');
  assert.equal(episodeCell('audioLanguages', withFile({ mediaInfo: { audioLanguages: 'x!y' } })), 'x!y');
  assert.equal(episodeCell('audioLanguages', withFile({ mediaInfo: {} })), '');
});

test('subtitles come from the media info', () => {
  assert.equal(episodeCell('subtitles', withFile({ mediaInfo: { subtitles: 'eng/ger' } })), 'English, German');
  assert.equal(episodeCell('subtitles', withFile({ mediaInfo: {} })), '');
  assert.equal(episodeCell('subtitles', withFile({})), '');
});

test('formats are joined with a comma', () => {
  assert.equal(episodeCell('formats', withFile({ customFormats: [{ id: 1, name: 'HDR' }, { id: 2, name: 'Atmos' }] })), 'HDR, Atmos');
  assert.equal(episodeCell('formats', withFile({ customFormats: [] })), '');
  assert.equal(episodeCell('formats', withFile({})), '');
});

test('score is the custom format score as text, also zero and negative', () => {
  const cf = [{ id: 1, name: 'x265' }];
  assert.equal(episodeCell('score', withFile({ customFormatScore: 120, customFormats: cf })), '+120');
  assert.equal(episodeCell('score', withFile({ customFormatScore: 0, customFormats: cf })), '+0');
  assert.equal(episodeCell('score', withFile({ customFormatScore: -5, customFormats: cf })), '-5');
  assert.equal(episodeCell('score', withFile({ customFormatScore: 120 })), '');
  assert.equal(episodeCell('score', withFile({ customFormatScore: 0, customFormats: [] })), '');
  assert.equal(episodeCell('score', ep()), '');
});

test('without a file every file column is empty', () => {
  for (const key of ['path', 'relativePath', 'size', 'languages', 'audio', 'video', 'dynamicRange', 'audioLanguages', 'subtitles', 'releaseGroup', 'formats', 'score', 'indexerFlags']) assert.equal(episodeCell(key, ep({ runtime: 45, absoluteEpisodeNumber: 3 })), '', key);
});

test('absolute and runtime show without a file', () => {
  const e = ep({ runtime: 45, absoluteEpisodeNumber: 3 });
  assert.equal(episodeCell('absolute', e), '3');
  assert.equal(episodeCell('runtime', e), '45 Minutes');
});

test('an unknown key gives an empty cell', () => {
  assert.equal(episodeCell('bogus', withFile({ size: 5, customFormatScore: 3 }, { runtime: 45 })), '');
});
