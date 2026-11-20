import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupByType, keyKept, urlExample, type Instance } from './instances.ts';

function inst(id: string, type: string, name: string): Instance {
  return { id, type, name, url: 'http://' + id, source: 'file', locked: false };
}

test('instances are grouped by type in a fixed order and sorted by name', () => {
  const groups = groupByType([
    inst('seerr', 'seerr', 'Seerr'),
    inst('aaa', 'sonarr', 'TV 4K'),
    inst('sab', 'sabnzbd', 'SABnzbd'),
    inst('zzz', 'sonarr', 'Anime'),
    inst('movies', 'radarr', 'Movies'),
    inst('idx', 'prowlarr', 'Prowlarr'),
  ]);
  assert.deepEqual(groups.map((g) => g.label), ['Sonarr', 'Radarr', 'SABnzbd', 'Prowlarr', 'Seerr']);
  assert.deepEqual(groups[0].instances.map((i) => i.id), ['zzz', 'aaa']);
  assert.equal(groups[0].type, 'sonarr');
});

test('empty groups are left out', () => {
  assert.deepEqual(groupByType([]), []);
  assert.deepEqual(groupByType([inst('movies', 'radarr', 'Movies')]).map((g) => g.type), ['radarr']);
});

test('equal names are ordered by id', () => {
  const g = groupByType([inst('b', 'radarr', 'Movies'), inst('a', 'radarr', 'Movies')]);
  assert.deepEqual(g[0].instances.map((i) => i.id), ['a', 'b']);
});

test('the API key is kept only while scheme, host and port stay the same', () => {
  assert.equal(keyKept('http://sonarr:8989', 'http://sonarr:8989/tv'), true);
  assert.equal(keyKept('http://Sonarr:8989', 'http://sonarr:8989'), true);
  assert.equal(keyKept('http://sonarr:8989', 'https://sonarr:8989'), false);
  assert.equal(keyKept('http://sonarr:8989', 'http://sonarr:8990'), false);
  assert.equal(keyKept('http://sonarr:8989', 'http://evil:8989'), false);
  assert.equal(keyKept('http://sonarr:8989', 'not a url'), false);
});

test('every type has an example URL with its default port', () => {
  assert.equal(urlExample('sonarr'), 'http://sonarr:8989');
  assert.equal(urlExample('radarr'), 'http://radarr:7878');
  assert.equal(urlExample('sabnzbd'), 'http://sabnzbd:8080');
  assert.equal(urlExample('prowlarr'), 'http://prowlarr:9696');
  assert.equal(urlExample('seerr'), 'http://seerr:5055');
});
