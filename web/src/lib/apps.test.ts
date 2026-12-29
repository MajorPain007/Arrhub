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
