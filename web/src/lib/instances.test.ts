import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useLang } from './i18n.ts';
import { keyKept, sorted, stateOf, tipOf, urlExample, type Check } from './instances.ts';

useLang('en');

const inst = (id: string, type: string, name: string) => ({ id, type, name, url: `http://${id}`, locked: false });
const check = (c: Partial<Check>): Check => ({ version: '1', errors: 0, warnings: 0, error: '', ...c });

test('instances are sorted by app, then name, then id', () => {
  const list = [inst('idx', 'prowlarr', 'Prowlarr'), inst('sab', 'sabnzbd', 'SABnzbd'), inst('b', 'sonarr', 'TV'), inst('a', 'sonarr', 'TV'), inst('z', 'sonarr', 'Anime'), inst('m', 'radarr', 'Movies')];
  assert.deepEqual(sorted(list).map((i) => i.id), ['z', 'a', 'b', 'm', 'sab', 'idx']);
  assert.equal(list[0].id, 'idx');
});

test('the API key is kept only while scheme, host and port stay the same', () => {
  assert.equal(keyKept('http://sonarr:8989', 'http://Sonarr:8989/tv'), true);
  assert.equal(keyKept('http://sonarr:8989', 'https://sonarr:8989'), false);
  assert.equal(keyKept('http://sonarr:8989', 'http://sonarr:8990'), false);
  assert.equal(keyKept('http://sonarr:8989', 'http://radarr:8989'), false);
  assert.equal(keyKept('http://sonarr:8989', 'nonsense'), false);
});

test('the example address uses the port of the app', () => {
  assert.equal(urlExample('sonarr'), 'http://sonarr:8989');
  assert.equal(urlExample('sabnzbd'), 'http://sabnzbd:8080');
});

test('an unreachable app or an error is red, a warning orange, the rest green', () => {
  assert.equal(stateOf(undefined), 'unknown');
  assert.equal(stateOf(check({})), 'ok');
  assert.equal(stateOf(check({ warnings: 2 })), 'warn');
  assert.equal(stateOf(check({ warnings: 2, errors: 1 })), 'err');
  assert.equal(stateOf(check({ error: 'timeout' })), 'err');
});

test('the tooltip names the reason', () => {
  assert.equal(tipOf('TV', undefined), 'TV');
  assert.equal(tipOf('TV', check({})), 'TV · no issues');
  assert.equal(tipOf('TV', check({ errors: 1, warnings: 2 })), 'TV · 1 error, 2 warnings');
  assert.equal(tipOf('TV', check({ error: 'timeout' })), 'TV · timeout');
});
