import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookupResults, resultFacts, searchDelay, searchable, type Result } from './add.ts';

const cover = (url: string, coverType = 'poster', extra: Record<string, unknown> = {}) => ({ coverType, url, ...extra });
const one = (type: 'sonarr' | 'radarr', raw: Record<string, unknown>, instance = 'inst') => lookupResults(type, [{ ...raw, [type === 'sonarr' ? 'tvdbId' : 'tmdbId']: 7 }], instance)[0];

test('the poster goes through the instance proxy path', () => {
  const r = one('sonarr', { images: [cover('/MediaCoverProxy/abc123/p.jpg')] }, 'sonarr-4k');
  assert.equal(r.poster, '/api/i/sonarr-4k/MediaCoverProxy/abc123/p.jpg');
  assert.equal(one('radarr', { images: [cover('/MediaCoverProxy/0F_a-9.x/poster.1.jpg')] }, 'radarr').poster, '/api/i/radarr/MediaCoverProxy/0F_a-9.x/poster.1.jpg');
});

test('the instance id is encoded in the poster path', () => {
  assert.equal(one('sonarr', { images: [cover('/MediaCoverProxy/a/b.jpg')] }, 'my inst/1').poster, '/api/i/my%20inst%2F1/MediaCoverProxy/a/b.jpg');
});

test('the instance defaults to an empty id', () => {
  const [r] = lookupResults('sonarr', [{ tvdbId: 7, images: [cover('/MediaCoverProxy/a/b.jpg')] }]);
  assert.equal(r.poster, '/api/i//MediaCoverProxy/a/b.jpg');
});

test('the first poster wins and other cover types are skipped', () => {
  const r = one('sonarr', { images: [cover('/MediaCoverProxy/a/banner.jpg', 'banner'), cover('/MediaCoverProxy/a/fan.jpg', 'fanart'), cover('/MediaCoverProxy/a/one.jpg'), cover('/MediaCoverProxy/a/two.jpg')] });
  assert.equal(r.poster, '/api/i/inst/MediaCoverProxy/a/one.jpg');
});

test('an unusable first poster is skipped for a usable later one', () => {
  const r = one('radarr', { images: [cover('https://img.example/x.jpg'), cover('/MediaCoverProxy/a/ok.jpg')] });
  assert.equal(r.poster, '/api/i/inst/MediaCoverProxy/a/ok.jpg');
});

test('no poster means an empty string', () => {
  const bad: Record<string, unknown>[] = [
    {},
    { images: [] },
    { images: 'x' },
    { images: [cover('/MediaCoverProxyX/a/b.jpg')] },
    { images: [cover('MediaCoverProxy/a/b.jpg')] },
    { images: [cover('/MediaCover/1')] },
    { images: [cover('/MediaCover/0/poster.jpg')] },
    { images: [cover('/MediaCover/abc/poster.jpg')] },
    { images: [cover('/MediaCover/1/../x.jpg')] },
    { images: [cover('/MediaCover/1/poster.jpg?x=1')] },
    { images: [cover('/MediaCover/1/poster.jpg?lastWrite=abc')] },
    { images: [cover('/a/b/c/d/MediaCover/1/poster.jpg')] },
    { images: [cover('/a b/MediaCover/1/poster.jpg')] },
    { images: [cover('/MediaCoverProxy/a')] },
    { images: [cover('/MediaCoverProxy/')] },
    { images: [cover('/MediaCoverProxy//b.jpg')] },
    { images: [cover('/MediaCoverProxy/a/b/c.jpg')] },
    { images: [cover('/MediaCoverProxy/../api/v3/series')] },
    { images: [cover('/MediaCoverProxy/a/..')] },
    { images: [cover('/MediaCoverProxy/a/b c.jpg')] },
    { images: [cover('/MediaCoverProxy/a/b%20c.jpg')] },
    { images: [cover('/MediaCoverProxy/a/b\\c.jpg')] },
    { images: [cover('/MediaCoverProxy/a/b.jpg?x=1')] },
    { images: [cover('http://evil.example/MediaCoverProxy/a/b.jpg')] },
    { images: [cover('https://image.tmdb.org/t/p/original/x.jpg')] },
    { images: [cover('//evil.example/MediaCoverProxy/a/b.jpg')] },
    { images: [{ coverType: 'poster' }] },
    { images: [{ coverType: 'poster', url: 5 }] },
  ];
  for (const raw of bad) assert.equal(one('sonarr', raw).poster, '', JSON.stringify(raw));
});

test('remoteUrl is never used', () => {
  const remote = 'https://artworks.thetvdb.com/p.jpg';
  assert.equal(one('sonarr', { images: [{ coverType: 'poster', remoteUrl: remote }] }).poster, '');
  assert.equal(one('radarr', { images: [{ coverType: 'poster', remoteUrl: remote, url: '/MediaCoverProxy/a/b.jpg' }] }).poster, '/api/i/inst/MediaCoverProxy/a/b.jpg');
});

test('Sonarr network, season count and rating come from the lookup', () => {
  const r = one('sonarr', { network: 'HBO', statistics: { seasonCount: 5 }, ratings: { value: 9.4, votes: 3 } });
  assert.equal(r.network, 'HBO');
  assert.equal(r.seasons, 5);
  assert.equal(r.rating, 9.4);
});

test('Radarr uses the studio and prefers the TMDb rating over IMDb', () => {
  const r = one('radarr', { studio: 'Warner', network: 'ignored', statistics: { seasonCount: 3 }, ratings: { tmdb: { value: 8.1 }, imdb: { value: 7.5 } } });
  assert.equal(r.network, 'Warner');
  assert.equal(r.seasons, 0);
  assert.equal(r.rating, 8.1);
  assert.equal(one('radarr', { ratings: { imdb: { value: 7.5 } } }).rating, 7.5);
});

test('Sonarr ignores the studio and Radarr ignores a flat rating value', () => {
  assert.equal(one('sonarr', { studio: 'Warner' }).network, '');
  assert.equal(one('radarr', { ratings: { value: 9 } }).rating, 0);
});

test('missing statistics, ratings and network fall back to empty values', () => {
  for (const type of ['sonarr', 'radarr'] as const) {
    const r = one(type, { title: 'x' });
    assert.deepEqual([r.network, r.seasons, r.rating, r.poster], ['', 0, 0, '']);
  }
  assert.deepEqual([one('sonarr', { statistics: {}, ratings: {} }).seasons, one('sonarr', { statistics: {}, ratings: {} }).rating], [0, 0]);
});

const res = (over: Partial<Result>): Result => ({ key: '1', title: 't', year: 2000, overview: '', id: 0, raw: {}, network: '', seasons: 0, rating: 0, poster: '', ...over });

test('facts list the network, the seasons and the rating in this order', () => {
  assert.deepEqual(resultFacts('sonarr', res({ network: 'HBO', seasons: 5, rating: 8.8 })), ['HBO', '5 seasons', 'Rating 8.8']);
  assert.deepEqual(resultFacts('radarr', res({ network: 'Warner', rating: 7 })), ['Warner', 'Rating 7.0']);
});

test('a single season is singular and zero seasons are left out', () => {
  assert.deepEqual(resultFacts('sonarr', res({ seasons: 1 })), ['1 season']);
  assert.deepEqual(resultFacts('sonarr', res({ seasons: 0 })), []);
  assert.deepEqual(resultFacts('sonarr', res({ seasons: 2 })), ['2 seasons']);
});

test('movies never show seasons', () => {
  assert.deepEqual(resultFacts('radarr', res({ seasons: 4 })), []);
});

test('the rating is rounded to one decimal and omitted when zero', () => {
  assert.deepEqual(resultFacts('sonarr', res({ rating: 8.265 })), ['Rating 8.3']);
  assert.deepEqual(resultFacts('sonarr', res({ rating: 10 })), ['Rating 10.0']);
  assert.deepEqual(resultFacts('sonarr', res({ rating: 0 })), []);
  assert.deepEqual(resultFacts('radarr', res({ network: '', seasons: 0, rating: 0 })), []);
});

test('a search needs at least three characters after trimming', () => {
  assert.equal(searchable(''), false);
  assert.equal(searchable('ab'), false);
  assert.equal(searchable('  ab  '), false);
  assert.equal(searchable('a b'), true);
  assert.equal(searchable('abc'), true);
  assert.equal(searchable('  abc '), true);
  assert.equal(searchable('äöü'), true);
});

test('the search waits 400 ms after typing', () => {
  assert.equal(searchDelay, 400);
});


test('a title that is already in the library gets its own cover, in the small size', () => {
  assert.equal(one('sonarr', { images: [cover('/MediaCover/1162/poster.jpg?lastWrite=639320996453759036')] }, 'as').poster, '/api/i/as/MediaCover/1162/poster-250.jpg?lastWrite=639320996453759036');
  assert.equal(one('radarr', { images: [cover('/MediaCover/1245/poster.jpg')] }, 'film').poster, '/api/i/film/MediaCover/1245/poster-250.jpg');
});

test('Radarr marks the cover of a title in the library with a hash instead of lastWrite', () => {
  assert.equal(one('radarr', { images: [cover('/MediaCover/1451/poster.jpg?h=97afcd54e9da15938c6f')] }, 'radarr').poster, '/api/i/radarr/MediaCover/1451/poster-250.jpg?h=97afcd54e9da15938c6f');
  assert.equal(one('radarr', { images: [cover('/MediaCover/1451/fanart.jpg?h=51f762477b091abc1260', 'fanart')] }, 'radarr').poster, '/api/i/radarr/MediaCover/1451/fanart-360.jpg?h=51f762477b091abc1260');
  for (const bad of ['/MediaCover/1/poster.jpg?h=', '/MediaCover/1/poster.jpg?h=xyz', '/MediaCover/1/poster.jpg?h=ab&x=1', '/MediaCover/1/poster.jpg?h=ab?lastWrite=1']) assert.equal(one('radarr', { images: [cover(bad)] }).poster, '', bad);
});

test('without a poster the fanart and then the banner stand in, in small sizes', () => {
  assert.equal(one('sonarr', { images: [cover('/MediaCoverProxy/a/b.jpg', 'banner'), cover('/MediaCoverProxy/a/f.jpg', 'fanart')] }).poster, '/api/i/inst/MediaCoverProxy/a/f.jpg');
  assert.equal(one('sonarr', { images: [cover('/MediaCoverProxy/a/b.jpg', 'banner')] }).poster, '/api/i/inst/MediaCoverProxy/a/b.jpg');
  assert.equal(one('sonarr', { images: [cover('/MediaCover/5/fanart.jpg?lastWrite=1', 'fanart')] }).poster, '/api/i/inst/MediaCover/5/fanart-360.jpg?lastWrite=1');
  assert.equal(one('sonarr', { images: [cover('/MediaCover/5/banner.jpg', 'banner')] }).poster, '/api/i/inst/MediaCover/5/banner-70.jpg');
});

test('a poster wins over fanart and banner whatever the order', () => {
  const r = one('sonarr', { images: [cover('/MediaCoverProxy/a/f.jpg', 'fanart'), cover('/MediaCoverProxy/a/b.jpg', 'banner'), cover('/MediaCoverProxy/a/p.jpg')] });
  assert.equal(r.poster, '/api/i/inst/MediaCoverProxy/a/p.jpg');
});

test('a URL base of the app is cut off and never reaches the proxy path', () => {
  assert.equal(one('sonarr', { images: [cover('/sonarr/MediaCover/7/poster.jpg?lastWrite=1')] }).poster, '/api/i/inst/MediaCover/7/poster-250.jpg?lastWrite=1');
  assert.equal(one('sonarr', { images: [cover('/sonarr/MediaCoverProxy/abc/p.jpg')] }).poster, '/api/i/inst/MediaCoverProxy/abc/p.jpg');
  assert.equal(one('radarr', { images: [cover('/apps/radarr/MediaCover/3/poster.jpg')] }).poster, '/api/i/inst/MediaCover/3/poster-250.jpg');
});
