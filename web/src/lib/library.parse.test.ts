import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSections, parseUrl, type Parsed } from './parse.ts';

const quality = { quality: { name: 'Bluray-1080p' }, revision: { version: 1, real: 0, isRepack: false } };

const section = (type: 'sonarr' | 'radarr', raw: Parsed, legend: string) => Object.fromEntries(parseSections(type, raw).find((s) => s.legend === legend)!.rows.map((r) => [r.label, r.value]));

const episode = (info: object = {}, rest: object = {}): Parsed => ({ parsedEpisodeInfo: { releaseTitle: 'Show.S01E02', seriesTitle: 'Show', seasonNumber: 1, episodeNumbers: [2], quality, ...info }, ...rest });

test('parseUrl encodes special characters in title and instance', () => {
  assert.equal(parseUrl('a b', 'A&B=C #1/2 ü?'), `/api/i/a%20b/api/v3/parse?title=${encodeURIComponent('A&B=C #1/2 ü?')}`);
});

test('the result has the groups of the originals', () => {
  assert.deepEqual(parseSections('sonarr', episode()).map((s) => s.legend), ['Release', 'Episode Info', 'Quality', 'Languages', 'Details']);
  assert.deepEqual(parseSections('radarr', { parsedMovieInfo: { quality } }).map((s) => s.legend), ['Release', 'Quality', 'Languages', 'Details']);
});

test('nothing parsed gives no groups', () => {
  assert.deepEqual(parseSections('sonarr', {}), []);
  assert.deepEqual(parseSections('sonarr', { parsedEpisodeInfo: null, series: null, episodes: null }), []);
  assert.deepEqual(parseSections('radarr', { parsedMovieInfo: null }), []);
});

test('episode numbers, flags and a dash for what is missing', () => {
  const info = section('sonarr', episode({ episodeNumbers: [9, 10], fullSeason: false, special: true }), 'Episode Info');
  assert.equal(info['Season Number'], '1');
  assert.equal(info['Episode Number(s)'], '9, 10');
  assert.equal(info['Absolute Episode Number(s)'], '-');
  assert.equal(info['Special'], 'True');
  assert.equal(info['Full Season'], 'False');
  assert.equal(section('sonarr', episode({ seasonNumber: 0, episodeNumbers: [1] }), 'Episode Info')['Season Number'], '0');
  assert.equal(section('sonarr', episode({ seasonNumber: 0, episodeNumbers: [], absoluteEpisodeNumbers: [12] }), 'Episode Info')['Season Number'], '-');
});

test('a second version is a proper unless it is a repack', () => {
  const of = (revision: object) => section('sonarr', episode({ quality: { ...quality, revision } }), 'Quality');
  assert.deepEqual([of({ version: 2 }).Proper, of({ version: 2 }).Repack, of({ version: 2 }).Version], ['True', '-', '2']);
  assert.deepEqual([of({ version: 2, isRepack: true }).Proper, of({ version: 2, isRepack: true }).Repack], ['-', 'True']);
  assert.deepEqual([of({ version: 1 }).Proper, of({ version: 1 }).Version], ['-', '-']);
});

test('details name the matched series and its episodes', () => {
  const raw = episode({}, { series: { title: 'Show', seriesType: 'anime' }, episodes: [{ seasonNumber: 0, episodeNumber: 2, absoluteEpisodeNumber: 14, title: 'Two' }, { seasonNumber: 0, episodeNumber: 3, title: 'Three' }], customFormats: [{ name: 'x265' }], customFormatScore: 0, languages: [{ name: 'English' }, { name: 'German' }] });
  assert.deepEqual(section('sonarr', raw, 'Details'), { 'Matched to Series': 'Show', 'Matched to Season': '0', 'Matched to Episodes': '2 (14) - Two\n3 - Three', 'Custom Formats': 'x265', 'Custom Format Score': '0' });
  assert.equal(section('sonarr', raw, 'Languages').Languages, 'English, German');
  assert.equal(section('sonarr', episode(), 'Details')['Matched to Series'], '-');
});

test('radarr shows the movie, its year and the ids found in the name', () => {
  const raw = { parsedMovieInfo: { releaseTitle: 'x', movieTitles: ['Film', 'Movie'], year: 1999, edition: 'Extended', imdbId: 'tt1', quality }, movie: { title: 'Film', year: 1999, originalLanguage: { name: 'English' } } };
  const release = section('radarr', raw, 'Release');
  assert.deepEqual([release['Movie Title'], release['All Titles'], release.Year, release.Edition, release['IMDb Id'], 'TMDB Id' in release], ['Film', 'Film, Movie', '1999', 'Extended', 'tt1', false]);
  const details = section('radarr', raw, 'Details');
  assert.deepEqual([details['Matched to Movie'], details['Original Language']], ['Film (1999)', 'English']);
});
