import { test } from 'node:test';
import assert from 'node:assert/strict';
import { languageChoices, qualityChoices } from './files.ts';

test('qualityChoices wraps each definition once in order', () => {
  const a = { quality: { id: 3, name: 'WEBDL-1080p', source: 'web', resolution: 1080 } };
  const b = { quality: { id: 7, name: 'Bluray-1080p', source: 'bluray', resolution: 1080 } };
  const out = qualityChoices([a, b, { quality: { ...a.quality } }]);
  assert.deepEqual(out, [
    { key: '3', label: 'WEBDL-1080p', value: { quality: a.quality, revision: { version: 1, real: 0, isRepack: false } } },
    { key: '7', label: 'Bluray-1080p', value: { quality: b.quality, revision: { version: 1, real: 0, isRepack: false } } },
  ]);
});

test('languageChoices offers every language of the app but not Any and Original', () => {
  const out = languageChoices([{ id: -1, name: 'Any' }, { id: -2, name: 'Original' }, { id: 0, name: 'Unknown' }, { id: 4, name: 'German' }, { id: 1, name: 'English' }]);
  assert.deepEqual(out.map((l) => l.name), ['Unknown', 'German', 'English']);
});
