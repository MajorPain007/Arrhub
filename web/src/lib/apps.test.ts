import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shortOf } from './apps.ts';

test('the short label comes from the last word of the name, at most 3 characters', () => {
  const cases: [string, string, string][] = [
    ['sonarr', 'Sonarr', 'Son'],
    ['sonarr_as', 'Sonarr Anime', 'Ani'],
    ['radarr', 'Radarr', 'Rad'],
    ['radarr_kids', 'Radarr Kids', 'Kid'],
    ['radarr4k', 'Radarr 4K', '4K'],
    ['sab', 'SABnzbd (Usenet)', 'Use'],
    ['x', 'überall', 'Übe'],
    ['sonarr_as', '', 'As'],
    ['x', '---', 'X'],
  ];
  for (const [id, name, want] of cases) assert.equal(shortOf({ id, name, short: '' }), want, name);
});

test('a stored short label wins over the name', () => {
  assert.equal(shortOf({ id: 'sonarr', name: 'Sonarr', short: 'TV' }), 'TV');
});

const mk = (id: string, name: string, short = '') => ({ id, name, short });

test('shortLabels disambiguates duplicates', async () => {
  const { shortLabels } = await import('./apps.ts');
  assert.deepEqual(shortLabels([]), []);
  assert.deepEqual(shortLabels([mk('sonarr', 'Sonarr'), mk('sonarr2', 'Sonarr 2')]), ['Son', 'So2']);
  assert.deepEqual(shortLabels([mk('sonarr', 'sonarr'), mk('sonarr2', 'sonarr2')]), ['Son', 'So2']);
  assert.deepEqual(shortLabels([mk('sonarr', 'Sonarr'), mk('sonarr_b', 'Sonarr'), mk('sonarr_c', 'Sonarr')]), ['Son', 'So2', 'So3']);
  assert.deepEqual(shortLabels([mk('a', 'A', 'TV'), mk('b', 'B', 'TV')]), ['TV', 'TV2']);
  assert.deepEqual(shortLabels([mk('sonarr', 'Sonarr'), mk('radarr', 'Radarr')]), ['Son', 'Rad']);
});

test('shortLabels results are unique and at most 3 characters', async () => {
  const { shortLabels } = await import('./apps.ts');
  const lists = [
    [mk('s', 'Son'), mk('s2', 'Son'), mk('s3', 'Son'), mk('s4', 'Son2'), mk('s5', 'Son')],
    [mk('a', 'A', 'TV'), mk('b', 'B', 'TV'), mk('c', 'C', 'T2'), mk('d', 'D', 'TV')],
    [mk('x', 'Radarr'), mk('y', 'Radarr'), mk('z', 'Radarr 2'), mk('w', 'Radarr 2')],
  ];
  for (const l of lists) {
    const r = shortLabels(l);
    assert.equal(r.length, l.length);
    assert.equal(new Set(r).size, r.length, r.join());
    for (const s of r) assert.ok(Array.from(s).length <= 3, s);
  }
});
