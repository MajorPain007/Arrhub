import { test } from 'node:test';
import assert from 'node:assert/strict';
import { posterUrl, shelfPosterUrl } from './activity.ts';
import { ambientFor } from './ambient.ts';
import { coverUrl, coverVersions, heroUrl } from './detail.ts';
import { bannerUrl, blurUrl, fanartUrl, libraryItems, logoUrl } from './library.ts';
import type { Instance } from './instances.ts';
import type { Route } from './router.ts';

const img = (coverType: string, url: string) => ({ coverType, url });

test('coverUrl appends the version of the cover when there is one', () => {
  assert.equal(coverUrl('s', 4, 'poster-250.jpg', 'lastWrite=638'), '/api/i/s/MediaCover/4/poster-250.jpg?lastWrite=638');
  assert.equal(coverUrl('r', 4, 'poster-250.jpg', 'h=9af0'), '/api/i/r/MediaCover/4/poster-250.jpg?h=9af0');
  assert.equal(coverUrl('s', 4, 'poster-250.jpg'), '/api/i/s/MediaCover/4/poster-250.jpg');
  assert.equal(heroUrl('s', 4, 'lastWrite=1'), '/api/i/s/MediaCover/4/fanart.jpg?lastWrite=1');
});

test('coverVersions reads lastWrite or h per cover type from the image list of the app', () => {
  const v = coverVersions([
    img('poster', '/MediaCover/4/poster.jpg?lastWrite=638'),
    img('fanart', '/sonarr/MediaCover/4/fanart.jpg?h=9af0'),
    img('banner', '/MediaCover/4/banner.jpg'),
    img('clearlogo', 'https://example.com/x.png?lastWrite=1'),
  ]);
  assert.deepEqual(v, { poster: 'lastWrite=638', fanart: 'h=9af0', clearlogo: 'lastWrite=1' });
});

test('coverVersions drops anything that is not a plain version', () => {
  for (const url of ['/MediaCover/4/poster.jpg?lastWrite=', '/MediaCover/4/poster.jpg?lastWrite=1&x=2', '/MediaCover/4/poster.jpg?h=XYZ', '/MediaCover/4/poster.jpg?x=1#lastWrite=1', '/MediaCover/4/poster.jpg?h=ab?lastWrite=1']) {
    assert.deepEqual(coverVersions([img('poster', url)]), {}, url);
  }
  assert.deepEqual(coverVersions(undefined), {});
  assert.deepEqual(coverVersions('x'), {});
  assert.deepEqual(coverVersions([{ coverType: 'poster' }, null, { url: '/MediaCover/4/poster.jpg?lastWrite=1' }]), {});
});

test('queue and shelf posters carry the version from the backend', () => {
  assert.equal(posterUrl({ instance: 's', seriesId: 4, posterVersion: 'lastWrite=7' }), '/api/i/s/MediaCover/4/poster-250.jpg?lastWrite=7');
  assert.equal(shelfPosterUrl({ instance: 'r', movieId: 2, posterVersion: 'h=ab' }), '/api/i/r/MediaCover/2/poster-500.jpg?h=ab');
  assert.equal(posterUrl({ instance: 's', seriesId: 4 }), '/api/i/s/MediaCover/4/poster-250.jpg');
});

test('library items keep the versions of their covers for every artwork view', () => {
  const [i] = libraryItems('sonarr', [{ id: 4, title: 'X', images: [img('poster', '/MediaCover/4/poster.jpg?lastWrite=1'), img('fanart', '/MediaCover/4/fanart.jpg?lastWrite=2'), img('banner', '/MediaCover/4/banner.jpg?lastWrite=3'), img('clearlogo', '/MediaCover/4/clearlogo.png?lastWrite=4')] } as never]);
  assert.deepEqual(i.versions, { poster: 'lastWrite=1', fanart: 'lastWrite=2', banner: 'lastWrite=3', clearlogo: 'lastWrite=4' });
  assert.equal(fanartUrl('s', 4, i.versions.fanart), '/api/i/s/MediaCover/4/fanart-360.jpg?lastWrite=2');
  assert.equal(blurUrl('s', 4, i.versions.fanart), '/api/i/s/MediaCover/4/fanart-180.jpg?lastWrite=2');
  assert.equal(bannerUrl('s', 4, i.versions.banner), '/api/i/s/MediaCover/4/banner.jpg?lastWrite=3');
  assert.equal(logoUrl('s', 4, i.versions.clearlogo), '/api/i/s/MediaCover/4/clearlogo.png?lastWrite=4');
  const [bare] = libraryItems('radarr', [{ id: 5, title: 'Y' } as never]);
  assert.deepEqual(bare.versions, {});
});

test('the dashboard backdrop uses the fanart version of the newest title', () => {
  const latest = [{ instance: 's', type: 'sonarr', id: 4, title: 'X', added: '', fanartVersion: 'lastWrite=9' }];
  assert.equal(ambientFor({ page: 'overview' } as Route, [] as Instance[], latest, 0).src, '/api/i/s/MediaCover/4/fanart-1280.jpg?lastWrite=9');
});
