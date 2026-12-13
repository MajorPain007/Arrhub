import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateText } from './format.ts';
import { bannerUrl, blurUrl, logoUrl, libraryItems, nextOf, storedView, views, type LibItem } from './library.ts';

const raw = (o: Record<string, unknown> = {}) => ({ id: 1, title: 'X', year: 2000, status: 'ended', monitored: true, added: '', qualityProfileId: 1, tags: [], ...o });
const one = (type: 'sonarr' | 'radarr', o: Record<string, unknown> = {}) => libraryItems(type, [raw(o)] as never)[0];
const blank = (o: Partial<LibItem>): LibItem => ({ ...one('sonarr'), ...o });

test('the views end with banner, glass, flip and shelf after fanart, in this order', () => {
  assert.deepEqual(views.map((v) => v.key), ['table', 'grid', 'overview', 'fanart', 'banner', 'glass', 'flip', 'shelf']);
  assert.deepEqual(views.map((v) => v.label), ['Table', 'Posters', 'Overview', 'Fanart', 'Banner', 'Glass', 'Flip', 'Shelf']);
});

test('the stored view knows banner and glass and still falls back to table', () => {
  assert.equal(storedView('banner'), 'banner');
  assert.equal(storedView('glass'), 'glass');
  assert.equal(storedView('Banner'), 'table');
  assert.equal(storedView(''), 'table');
});

test('banner and logo are true only for their own cover type', () => {
  const i = one('sonarr', { images: [{ coverType: 'poster' }, { coverType: 'banner' }, { coverType: 'clearlogo' }] });
  assert.equal(i.banner, true);
  assert.equal(i.logo, true);
  const onlyBanner = one('sonarr', { images: [{ coverType: 'banner' }, { coverType: 'fanart' }] });
  assert.equal(onlyBanner.banner, true);
  assert.equal(onlyBanner.logo, false);
  const onlyLogo = one('radarr', { images: [{ coverType: 'clearlogo' }] });
  assert.equal(onlyLogo.banner, false);
  assert.equal(onlyLogo.logo, true);
});

test('missing or empty images give false for both', () => {
  for (const o of [{}, { images: [] }, { images: [{ coverType: 'poster' }, { coverType: 'fanart' }] }]) {
    for (const type of ['sonarr', 'radarr'] as const) {
      const i = one(type, o);
      assert.equal(i.banner, false);
      assert.equal(i.logo, false);
    }
  }
});

test('the cover type must match exactly', () => {
  const i = one('sonarr', { images: [{ coverType: 'Banner' }, { coverType: 'banners' }, { coverType: 'logo' }, { coverType: 'clearlogo ' }] });
  assert.equal(i.banner, false);
  assert.equal(i.logo, false);
});

test('next is the next airing text or empty', () => {
  assert.equal(one('sonarr', { nextAiring: '2026-12-01T20:00:00Z' }).next, '2026-12-01T20:00:00Z');
  assert.equal(one('sonarr').next, '');
  assert.equal(one('sonarr', { nextAiring: '' }).next, '');
  assert.equal(one('radarr').next, '');
});

test('the new fields exist on every item and are typed', () => {
  const [a, b] = libraryItems('sonarr', [raw({ id: 1, images: [{ coverType: 'banner' }] }), raw({ id: 2 })] as never);
  for (const i of [a, b]) {
    assert.equal(typeof i.banner, 'boolean');
    assert.equal(typeof i.logo, 'boolean');
    assert.equal(typeof i.next, 'string');
  }
  assert.equal(a.banner, true);
  assert.equal(b.banner, false);
});

const pick = (o: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.map((k) => [k, o[k]]));

test('the new fields do not disturb the old ones', () => {
  const i = one('sonarr', { overview: 'Plot', network: 'HBO', statistics: { sizeOnDisk: 5, episodeCount: 4, episodeFileCount: 2, seasonCount: 1 }, images: [{ coverType: 'banner' }], nextAiring: '2026-12-01T20:00:00Z' });
  assert.deepEqual(pick(i, ['id', 'title', 'year', 'status', 'monitored', 'added', 'size', 'profileId', 'tagIds', 'missing', 'info', 'episodes', 'files', 'overview', 'maker', 'seasons', 'banner', 'logo', 'next']), { id: 1, title: 'X', year: 2000, status: 'ended', monitored: true, added: '', size: 5, profileId: 1, tagIds: [], missing: true, info: '2/4', episodes: 4, files: 2, overview: 'Plot', maker: 'HBO', seasons: 1, banner: true, logo: false, next: '2026-12-01T20:00:00Z' });
});

test('the urls point to the media cover files of the instance', () => {
  assert.equal(bannerUrl('sonarr', 7), '/api/i/sonarr/MediaCover/7/banner.jpg');
  assert.equal(logoUrl('sonarr', 7), '/api/i/sonarr/MediaCover/7/clearlogo.png');
  assert.equal(blurUrl('sonarr', 7), '/api/i/sonarr/MediaCover/7/fanart-180.jpg');
});

test('the instance id is url encoded in all three urls', () => {
  assert.equal(bannerUrl('s 1/x', 3), '/api/i/s%201%2Fx/MediaCover/3/banner.jpg');
  assert.equal(logoUrl('s 1/x', 3), '/api/i/s%201%2Fx/MediaCover/3/clearlogo.png');
  assert.equal(blurUrl('ä&?', 3), `/api/i/${encodeURIComponent('ä&?')}/MediaCover/3/fanart-180.jpg`);
});

test('nextOf names the next episode with the formatted date', () => {
  const iso = '2026-12-01T20:00:00Z';
  assert.equal(nextOf(blank({ next: iso })), `Next episode ${dateText(iso)}`);
  assert.match(nextOf(blank({ next: iso })), /^Next episode \S/);
});

test('nextOf is empty without a next airing', () => {
  assert.equal(nextOf(blank({ next: '' })), '');
  assert.equal(nextOf(one('radarr')), '');
});
