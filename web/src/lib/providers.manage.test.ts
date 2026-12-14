import { test } from 'node:test';
import assert from 'node:assert/strict';
import { manageFlagsOf, tagModes } from './providers.ts';

test('the manage dialog offers the bulk fields of each area', () => {
  assert.deepEqual(manageFlagsOf('indexer', 'sonarr').map((f) => f.key), ['enableRss', 'enableAutomaticSearch', 'enableInteractiveSearch']);
  assert.deepEqual(manageFlagsOf('downloadclient', 'radarr').map((f) => f.key), ['enable', 'removeCompletedDownloads', 'removeFailedDownloads']);
});

test('import lists name their switches per app', () => {
  assert.deepEqual(manageFlagsOf('importlist', 'sonarr').map((f) => f.key), ['enableAutomaticAdd']);
  assert.deepEqual(manageFlagsOf('importlist', 'radarr').map((f) => f.key), ['enabled', 'enableAuto']);
});

test('areas without bulk fields offer none, tags can be added, removed or replaced', () => {
  assert.deepEqual(manageFlagsOf('notification', 'sonarr'), []);
  assert.deepEqual(tagModes().map((m) => m.value), ['add', 'remove', 'replace']);
});

test('a priority is a whole number from 1 to 50, empty means no change', async () => {
  const { priorityOf } = await import('./providers.ts');
  for (const empty of ['', null, undefined]) assert.equal(priorityOf(empty), null);
  assert.equal(priorityOf('7'), 7);
  assert.equal(priorityOf(50), 50);
  for (const bad of [0, 51, -1, 2.5, 'x', NaN]) assert.equal(priorityOf(bad), null, String(bad));
});

test('a test result without isValid does not count as passed', async () => {
  const { testAllResults } = await import('./providers.ts');
  assert.equal(testAllResults([{ id: 1 }])[0].ok, false);
});
