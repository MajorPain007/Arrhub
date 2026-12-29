import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storedHistoryFields, storedQueueFields } from './lib/activity.ts';
import { defaultWantedFields, wantedSortKey, wantedSorts } from './lib/wanted.ts';

test('the columns start as in the originals and a choice of the user wins', () => {
  assert.deepEqual(storedQueueFields(null), ['episodeTitle', 'quality', 'formats', 'timeLeft']);
  assert.deepEqual(storedQueueFields('["size"]'), ['size']);
  assert.deepEqual(storedHistoryFields(null), ['episodeTitle', 'quality', 'formats']);
  assert.deepEqual(defaultWantedFields('sonarr', 'missing'), ['airDate', 'status']);
});

test('a table head sorts exactly by the keys the app knows', () => {
  assert.equal(wantedSortKey('sonarr', 'title'), 'series.sortTitle');
  assert.equal(wantedSortKey('sonarr', 'airDate'), 'episodes.airDateUtc');
  assert.equal(wantedSortKey('sonarr', 'status'), undefined);
  assert.equal(wantedSortKey('radarr', 'status'), 'movieMetadata.status');
  assert.equal(wantedSortKey('radarr', 'quality'), undefined);
  for (const type of ['sonarr', 'radarr'] as const) {
    const fields = ['title', 'lastSearched', 'airDate', 'status', 'inCinemas', 'digital', 'physical', 'runtime'];
    const known = wantedSorts(type).map((s) => s.key);
    for (const f of fields) assert.ok([undefined, ...known].includes(wantedSortKey(type, f)));
  }
});
