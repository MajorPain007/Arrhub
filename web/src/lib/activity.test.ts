import { test } from 'node:test';
import assert from 'node:assert/strict';
import { posterUrl, type QueueItem } from './activity.ts';

const base: QueueItem = { key: 'k', instance: 'sonarr', type: 'sonarr', title: 'Show', size: 0, left: 0, progress: 0, timeLeft: 0, status: '', warnings: [] };

test('poster of a series or movie goes through the MediaCover proxy of its instance', () => {
  assert.equal(posterUrl({ ...base, seriesId: 12 }), '/api/i/sonarr/MediaCover/12/poster-250.jpg');
  assert.equal(posterUrl({ ...base, instance: 'radarr-4k', type: 'radarr', movieId: 7 }), '/api/i/radarr-4k/MediaCover/7/poster-250.jpg');
});

test('items without series or movie have no poster', () => {
  assert.equal(posterUrl({ ...base, instance: 'sab', type: 'sabnzbd' }), '');
});
