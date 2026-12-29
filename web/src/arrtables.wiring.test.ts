import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrHistoryFields, arrQueueFields, storedHistoryFields, storedQueueFields } from './lib/activity.ts';
import { arrWantedFields, wantedSortKey, wantedSorts } from './lib/wanted.ts';
import { read } from './testkit.ts';

test('the columns start as in the originals and a choice of the user wins', () => {
  assert.deepEqual(storedQueueFields(null, arrQueueFields()), ['episodeTitle', 'quality', 'formats', 'timeLeft']);
  assert.deepEqual(storedQueueFields('["size"]', arrQueueFields()), ['size']);
  assert.deepEqual(storedHistoryFields(null, arrHistoryFields()), ['episodeTitle', 'quality', 'formats']);
  assert.deepEqual(arrWantedFields('sonarr', 'missing'), ['airDate', 'status']);
});

test('the choice of columns is kept apart from the other look', () => {
  assert.match(read('pages/Activity.svelte'), /look\.arr \? `\$\{queueFieldsKey\}\.arr` : queueFieldsKey/);
  assert.match(read('pages/ActivityHistory.svelte'), /look\.arr \? `\$\{historyFieldsKey\}\.arr` : historyFieldsKey/);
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
