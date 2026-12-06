import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sectionsFor } from './settings.ts';
import { recordDef } from './records.ts';

const keys = (type: string) => sectionsFor(type).map((s) => s.key);

test('Radarr has release profiles as records', () => {
  const s = sectionsFor('radarr').find((x) => x.key === 'releaseprofile')!;
  assert.ok(s);
  assert.equal(s.kind, 'records');
  assert.ok(recordDef('releaseprofile', 'radarr'));
  assert.equal(recordDef('releaseprofile', 'radarr')!.path, 'releaseprofile');
  assert.ok(recordDef('releaseprofile', 'sonarr'));
});

test('Sonarr has the metadata source info right before tags', () => {
  const list = sectionsFor('sonarr');
  const i = list.findIndex((s) => s.key === 'metadatasource');
  assert.ok(i >= 0);
  assert.equal(list[i].label, 'Metadata Source');
  assert.equal(list[i].kind, 'info');
  assert.equal(list[i + 1].key, 'tag');
});

test('Radarr does not know the metadata source', () => {
  assert.ok(!keys('radarr').includes('metadatasource'));
  assert.ok(keys('radarr').includes('tag'));
});

test('the metadata provider area still exists for both apps', () => {
  assert.ok(keys('sonarr').includes('metadata'));
  assert.ok(keys('radarr').includes('metadata'));
});
