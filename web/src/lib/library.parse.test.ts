import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRows, parseUrl } from './parse.ts';

const q = { quality: { name: 'Bluray-1080p' } };

test('parseUrl builds the parse path', () => {
  assert.equal(parseUrl('i1', 'Show.S01E02'), '/api/i/i1/api/v3/parse?title=Show.S01E02');
});

test('parseUrl encodes special characters in title and instance', () => {
  assert.equal(parseUrl('a b', 'A&B=C #1/2 ü?'), `/api/i/a%20b/api/v3/parse?title=${encodeURIComponent('A&B=C #1/2 ü?')}`);
});

test('sonarr rows for a single episode, in order', () => {
  const raw = {
    title: 't',
    parsedEpisodeInfo: { releaseTitle: 'x', seriesTitle: 'Show', seasonNumber: 1, episodeNumbers: [2], quality: q, releaseGroup: 'GRP', languages: [{ name: 'English' }, { name: 'German' }], fullSeason: false, special: false },
    series: { title: 'Show', year: 2010 },
    episodes: [{ seasonNumber: 1, episodeNumber: 2, title: 'Two' }],
  };
  assert.deepEqual(parseRows('sonarr', raw), [
    { label: 'Series', value: 'Show (2010)' },
    { label: 'Season', value: '1' },
    { label: 'Episodes', value: 'S01E02' },
    { label: 'Quality', value: 'Bluray-1080p' },
    { label: 'Release Group', value: 'GRP' },
    { label: 'Languages', value: 'English, German' },
  ]);
});

test('sonarr multiple episodes are joined', () => {
  const raw = {
    parsedEpisodeInfo: { seasonNumber: 2, episodeNumbers: [9, 10], quality: q },
    series: { title: 'Show', year: 0 },
    episodes: [{ seasonNumber: 2, episodeNumber: 9, title: 'a' }, { seasonNumber: 2, episodeNumber: 10, title: 'b' }],
  };
  const rows = parseRows('sonarr', raw);
  assert.deepEqual(rows.find((r) => r.label === 'Episodes'), { label: 'Episodes', value: 'S02E09, S02E10' });
  assert.deepEqual(rows.find((r) => r.label === 'Series'), { label: 'Series', value: 'Show' });
});

test('sonarr episode codes fall back to season and episode numbers', () => {
  const raw = { parsedEpisodeInfo: { seasonNumber: 3, episodeNumbers: [4, 5], quality: q }, series: { title: 'Show' }, episodes: [] };
  const rows = parseRows('sonarr', raw);
  assert.deepEqual(rows.find((r) => r.label === 'Episodes'), { label: 'Episodes', value: 'S03E04, S03E05' });
  assert.equal(rows.find((r) => r.label === 'Season'), undefined);
});

test('sonarr full season shows season and flag', () => {
  const raw = { parsedEpisodeInfo: { seasonNumber: 4, episodeNumbers: [], fullSeason: true, quality: q }, series: { title: 'Show', year: 2001 }, episodes: [] };
  const rows = parseRows('sonarr', raw);
  assert.deepEqual(rows.find((r) => r.label === 'Season'), { label: 'Season', value: '4' });
  assert.deepEqual(rows.find((r) => r.label === 'Full Season'), { label: 'Full Season', value: 'Yes' });
  assert.equal(rows.find((r) => r.label === 'Episodes'), undefined);
});

test('sonarr special flag and false flags', () => {
  const raw = { parsedEpisodeInfo: { seasonNumber: 0, episodeNumbers: [1], special: true, fullSeason: false, quality: q }, series: { title: 'Show' }, episodes: [{ seasonNumber: 0, episodeNumber: 1, title: 's' }] };
  const rows = parseRows('sonarr', raw);
  assert.deepEqual(rows.find((r) => r.label === 'Special'), { label: 'Special', value: 'Yes' });
  assert.equal(rows.find((r) => r.label === 'Full Season'), undefined);
  assert.deepEqual(rows.find((r) => r.label === 'Episodes'), { label: 'Episodes', value: 'S00E01' });
  assert.deepEqual(rows.find((r) => r.label === 'Season'), { label: 'Season', value: '0' });
});

test('sonarr skips empty values', () => {
  const raw = { parsedEpisodeInfo: { seasonNumber: 1, episodeNumbers: [1], quality: q, releaseGroup: '', languages: [] }, series: { title: 'Show' }, episodes: [{ seasonNumber: 1, episodeNumber: 1, title: 'x' }] };
  const labels = parseRows('sonarr', raw).map((r) => r.label);
  assert.equal(labels.includes('Release Group'), false);
  assert.equal(labels.includes('Languages'), false);
});

test('sonarr without a series and without parsed info gives no rows', () => {
  assert.deepEqual(parseRows('sonarr', { title: 'nothing' }), []);
  assert.deepEqual(parseRows('sonarr', {}), []);
  assert.deepEqual(parseRows('sonarr', { title: 'x', parsedEpisodeInfo: null, series: null, episodes: null }), []);
});

test('sonarr with parsed info but no series does not throw', () => {
  assert.doesNotThrow(() => parseRows('sonarr', { parsedEpisodeInfo: { seasonNumber: 1, episodeNumbers: [1], quality: q }, series: null, episodes: undefined }));
});

test('radarr rows from the movie', () => {
  const raw = { title: 't', parsedMovieInfo: { movieTitles: ['Other'], year: 1999, quality: q, releaseGroup: 'GRP', languages: [{ name: 'English' }] }, movie: { title: 'Film', year: 2001 } };
  assert.deepEqual(parseRows('radarr', raw), [
    { label: 'Movie', value: 'Film (2001)' },
    { label: 'Quality', value: 'Bluray-1080p' },
    { label: 'Release Group', value: 'GRP' },
    { label: 'Languages', value: 'English' },
  ]);
});

test('radarr falls back to the parsed title and year without a movie', () => {
  const raw = { parsedMovieInfo: { movieTitles: ['Parsed'], year: 1999, quality: q } };
  assert.deepEqual(parseRows('radarr', raw), [{ label: 'Movie', value: 'Parsed (1999)' }, { label: 'Quality', value: 'Bluray-1080p' }]);
});

test('radarr fallback title without year has no brackets', () => {
  const rows = parseRows('radarr', { parsedMovieInfo: { movieTitles: ['Parsed'], year: 0 }, movie: null });
  assert.deepEqual(rows, [{ label: 'Movie', value: 'Parsed' }]);
});

test('radarr movie without year has no brackets', () => {
  assert.deepEqual(parseRows('radarr', { movie: { title: 'Film' } })[0], { label: 'Movie', value: 'Film' });
});

test('radarr with nothing recognised gives no rows', () => {
  assert.deepEqual(parseRows('radarr', {}), []);
  assert.deepEqual(parseRows('radarr', { title: 'x' }), []);
  assert.deepEqual(parseRows('radarr', { title: 'x', parsedMovieInfo: null, movie: null }), []);
});

test('radarr with parsed info but no titles does not throw', () => {
  assert.doesNotThrow(() => parseRows('radarr', { parsedMovieInfo: { movieTitles: [], quality: q }, movie: undefined }));
});

test('sonarr without a matching series still shows what the title parser found', () => {
  const rows = parseRows('sonarr', { parsedEpisodeInfo: { seriesTitle: 'Unknown Show Name', seasonNumber: 1, episodeNumbers: [2], quality: { quality: { name: 'WEBDL-1080p' } }, releaseGroup: 'GRP' }, series: null });
  assert.deepEqual(rows.map((r) => r.label), ['Series', 'Episodes', 'Quality', 'Release Group']);
  assert.equal(rows[0].value, 'Unknown Show Name');
});
