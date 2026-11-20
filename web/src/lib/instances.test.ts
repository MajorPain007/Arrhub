import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupByType, type Instance } from './instances.ts';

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
