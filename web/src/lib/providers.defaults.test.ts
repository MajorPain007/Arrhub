import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloneable, copyOf, newProvider, type Provider } from './providers.ts';

const schema = (rest: Record<string, unknown>): Provider => ({ name: '', implementation: 'X', implementationName: 'X', fields: [], ...rest }) as unknown as Provider;

test('a new indexer is on for everything it supports', () => {
  const p = newProvider('indexer', schema({ enableRss: false, enableAutomaticSearch: false, enableInteractiveSearch: false, supportsRss: true, supportsSearch: false }));
  assert.deepEqual([p.enableRss, p.enableAutomaticSearch, p.enableInteractiveSearch, p.name], [true, false, false, 'X']);
});

test('a new download client is on', () => {
  assert.equal(newProvider('downloadclient', schema({ enable: false })).enable, true);
});

test('a new connection reacts to every supported event except the health ones', () => {
  const p = newProvider('notification', schema({ onGrab: false, supportsOnGrab: true, onRename: false, supportsOnRename: false, onHealthIssue: false, supportsOnHealthIssue: true, onHealthRestored: false, supportsOnHealthRestored: true, includeHealthWarnings: false }));
  assert.deepEqual([p.onGrab, p.onRename, p.onHealthIssue, p.onHealthRestored, p.includeHealthWarnings], [true, false, false, false, false]);
});

test('new import lists start with the values of the originals', () => {
  const sonarr = newProvider('importlist', schema({ enableAutomaticAdd: false, shouldMonitor: 'unknown', seriesType: 'standard', seasonFolder: false }));
  assert.deepEqual([sonarr.enableAutomaticAdd, sonarr.shouldMonitor, sonarr.seasonFolder], [true, 'all', true]);
  const radarr = newProvider('importlist', schema({ enabled: false, enableAuto: true, minimumAvailability: 'tba' }));
  assert.deepEqual([radarr.enabled, radarr.enableAuto, radarr.minimumAvailability], [false, true, 'released']);
});

test('a copy has no id and no secrets, the original stays as it is', () => {
  const p = schema({ id: 4, name: 'A', fields: [{ name: 'apiKey', privacy: 'apiKey', value: '********' }, { name: 'baseUrl', privacy: 'normal', value: 'http://x' }] });
  const c = copyOf(p);
  assert.equal('id' in c, false);
  assert.equal(c.name, 'A - Copy');
  assert.deepEqual(c.fields.map((f) => f.value), ['', 'http://x']);
  assert.equal(p.fields[0].value, '********');
});

test('indexers can be cloned everywhere, import lists only in Radarr', () => {
  assert.deepEqual([cloneable('indexer', 'sonarr'), cloneable('importlist', 'radarr'), cloneable('importlist', 'sonarr'), cloneable('downloadclient', 'radarr')], [true, true, false, false]);
});
