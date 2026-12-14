import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insertToken, tokensFor } from './tokens.ts';
import { t } from './i18n.ts';

const find = (type: string, title: string) => tokensFor(type).find((g) => t(g.title) === title);

test('Sonarr groups come in the order of the original', () => {
  assert.deepEqual(tokensFor('sonarr').map((g) => t(g.title)), ['Series', 'Series ID', 'Season', 'Episode', 'Air Date', 'Episode Title', 'Quality', 'Media Info', 'Other', 'Original']);
});

test('Radarr groups come in the order of the original', () => {
  assert.deepEqual(tokensFor('radarr').map((g) => t(g.title)), ['Movie', 'Movie ID', 'Quality', 'Media Info', 'Release Group', 'Edition', 'Custom Formats', 'Original']);
});

test('Sonarr tokens', () => {
  assert.equal(find('sonarr', 'Series')!.tokens.length, 14);
  assert.equal(find('sonarr', 'Series')!.tokens[0], '{Series Title}');
  assert.equal(find('sonarr', 'Series')!.tokens.at(-1), '{Series Year}');
  assert.deepEqual(find('sonarr', 'Series ID')!.tokens, ['{ImdbId}', '{TvdbId}', '{TmdbId}', '{TvMazeId}']);
  assert.deepEqual(find('sonarr', 'Season')!.tokens, ['{season:0}', '{season:00}']);
  assert.deepEqual(find('sonarr', 'Episode')!.tokens, ['{episode:0}', '{episode:00}']);
  assert.deepEqual(find('sonarr', 'Air Date')!.tokens, ['{Air-Date}', '{Air Date}']);
  assert.deepEqual(find('sonarr', 'Episode Title')!.tokens, ['{Episode Title}', '{Episode CleanTitle}']);
  assert.equal(find('sonarr', 'Media Info')!.tokens.length, 10);
  assert.deepEqual(find('sonarr', 'Other')!.tokens, ['{Release Group}', '{Custom Formats}', '{Custom Format:FormatName}']);
  assert.deepEqual(find('sonarr', 'Original')!.tokens, ['{Original Title}', '{Original Filename}']);
});

test('Radarr tokens', () => {
  assert.equal(find('radarr', 'Movie')!.tokens.length, 15);
  assert.ok(find('radarr', 'Movie')!.tokens.includes('{Movie Title:DE}'));
  assert.equal(find('radarr', 'Movie')!.tokens.at(-1), '{Release Year}');
  assert.deepEqual(find('radarr', 'Movie ID')!.tokens, ['{ImdbId}', '{TmdbId}']);
  assert.equal(find('radarr', 'Media Info')!.tokens.length, 12);
  assert.ok(find('radarr', 'Media Info')!.tokens.includes('{MediaInfo 3D}'));
  assert.deepEqual(find('radarr', 'Edition')!.tokens, ['{Edition Tags}']);
  assert.deepEqual(find('radarr', 'Release Group')!.tokens, ['{Release Group}']);
});

test('the apps differ', () => {
  const all = (type: string) => tokensFor(type).flatMap((g) => g.tokens);
  assert.ok(all('sonarr').includes('{Series Title}') && !all('radarr').includes('{Series Title}'));
  assert.ok(all('radarr').includes('{Edition Tags}') && !all('sonarr').includes('{Edition Tags}'));
});

test('inserting into an empty value and at the ends', () => {
  assert.deepEqual(insertToken('', '{Series Title}', 0, 0), { value: '{Series Title}', caret: 14 });
  assert.deepEqual(insertToken('abc', 'X', 0, 0), { value: 'Xabc', caret: 1 });
  assert.deepEqual(insertToken('abc', 'X', 3, 3), { value: 'abcX', caret: 4 });
  assert.deepEqual(insertToken('abc', 'X', 1, 1), { value: 'aXbc', caret: 2 });
});

test('a selection is replaced', () => {
  assert.deepEqual(insertToken('abcdef', '{x}', 1, 4), { value: 'a{x}ef', caret: 4 });
  assert.deepEqual(insertToken('abc', 'XY', 0, 3), { value: 'XY', caret: 2 });
});

test('swapped bounds are balanced', () => {
  assert.deepEqual(insertToken('abcdef', 'X', 4, 1), { value: 'aXef', caret: 2 });
});

test('out of range bounds are clamped', () => {
  assert.deepEqual(insertToken('abc', 'X', -5, 99), { value: 'X', caret: 1 });
  assert.deepEqual(insertToken('abc', 'X', 50, 60), { value: 'abcX', caret: 4 });
  assert.deepEqual(insertToken('abc', 'X', -3, -1), { value: 'Xabc', caret: 1 });
});
