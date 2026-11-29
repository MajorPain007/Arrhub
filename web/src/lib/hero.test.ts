import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heroUrl, coverUrl } from './detail.ts';
import { shelfPosterUrl } from './activity.ts';
import { read } from '../testkit.ts';

const page = (n: string) => read(`./pages/${n}.svelte`);
const backdrops = (s: string) => s.match(/<Backdrop[^>]*>/g) ?? [];

test('heroUrl is the original fanart', () => {
  assert.equal(heroUrl('sonarr', 12), coverUrl('sonarr', 12, 'fanart.jpg'));
  assert.equal(heroUrl('radarr-4k', 7), '/api/i/radarr-4k/MediaCover/7/fanart.jpg');
});

test('shelfPosterUrl uses poster-500 for series and movies', () => {
  assert.equal(shelfPosterUrl({ instance: 'sonarr', seriesId: 12 }), '/api/i/sonarr/MediaCover/12/poster-500.jpg');
  assert.equal(shelfPosterUrl({ instance: 'radarr-4k', movieId: 7 }), '/api/i/radarr-4k/MediaCover/7/poster-500.jpg');
});

test('shelfPosterUrl is empty without an id', () => {
  assert.equal(shelfPosterUrl({ instance: 'sab' }), '');
  assert.equal(shelfPosterUrl({ instance: 'sonarr', seriesId: 0 }), '');
});

test('banners use heroUrl and never fanart-1280', () => {
  for (const n of ['Activity', 'Dashboard']) {
    const s = page(n);
    const b = backdrops(s);
    assert.ok(b.length > 0, n);
    for (const t of b) {
      assert.ok(!t.includes('fanart-1280'), n);
      assert.match(t, /heroUrl/, n);
    }
    assert.ok(!s.includes('fanart-1280'), n);
  }
});

test('poster shelves use shelfPosterUrl', () => {
  for (const n of ['Activity', 'Dashboard']) {
    const lifts = page(n).match(/<Poster lift src=\{[^\n]*\}/g) ?? [];
    assert.ok(lifts.length > 0, n);
    for (const t of lifts) {
      assert.match(t, /shelfPosterUrl/, n);
      assert.ok(!/[^f]posterUrl|^posterUrl/.test(t.replace('shelfPosterUrl', '')), n);
    }
  }
});

test('the small queue row images keep posterUrl', () => {
  const s = page('Activity');
  assert.match(s, /<Poster src=\{posterUrl\(item\)\}[^>]*width="40px"/);
});
