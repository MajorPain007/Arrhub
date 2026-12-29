import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageOf } from './apps.ts';
import { useLang } from './i18n.ts';
import { appMenu } from './menu.ts';
import { categoryNames, downloadPath, filterHits, grabEach, grabCall, hitRows, searchPath, searchTypes, sortHits, type HitRecord } from './prowlarrsearch.ts';
import { parseHash } from './router.ts';
import { saveFile } from './save.ts';
import { germanApps } from '../lang/apps.sample.ts';

const usenet: HitRecord = {
  guid: 'arrhub-test-1',
  indexerId: 21,
  indexer: 'Mock',
  title: 'Arrhub.Test.Show.S01E01.720p',
  size: 1288490189,
  ageMinutes: 18041,
  grabs: 3,
  protocol: 'usenet',
  categories: [{ id: 5000, name: 'TV' }, { id: 105000 }, { id: 5040, name: 'TV/HD' }],
  downloadUrl: 'http://prowlarr:9696/21/download?apikey=(hidden)&link=abc%2Bdef&file=Arrhub.Test.Show',
  fileName: 'Arrhub.Test.Show.S01E01.720p.nzb',
};

const torrent: HitRecord = { guid: 't-1', indexerId: 9, indexer: 'Tracker', title: 'Another.Movie.2020.1080p', size: 5e9, ageMinutes: 30, seeders: 12, leechers: 4, grabs: 0, protocol: 'torrent', categories: [{ id: 2000, name: 'Movies' }], downloadUrl: 'http://prowlarr:9696/prowlarr/9/download?apikey=(hidden)&link=x&file=Another' };

test('the Prowlarr menu has a search page between the indexers and the history', () => {
  assert.deepEqual(appMenu('prowlarr').slice(0, 3).map((m) => [m.label, m.area]), [['Indexers', 'indexers'], ['Search', 'search'], ['History', 'history']]);
  assert.equal(pageOf('prowlarr', parseHash('#/app/p/search') as { page: 'app'; id: string }), 'search');
  for (const type of ['sonarr', 'radarr', 'sabnzbd']) assert.equal(pageOf(type, { page: 'app', id: 'x', area: 'search' }), null, type);
});

test('a search asks Prowlarr for term, search type, indexers and categories', () => {
  assert.equal(searchPath('/api/i/p/api/v1', { query: 'the show', type: 'tvsearch', indexerIds: [21, 9], categories: [5000, 5040] }), '/api/i/p/api/v1/search?query=the+show&type=tvsearch&indexerIds=21&indexerIds=9&categories=5000&categories=5040&limit=100&offset=0');
  assert.equal(searchPath('/api/i/p/api/v1', { query: '', type: 'search', indexerIds: [], categories: [] }), '/api/i/p/api/v1/search?query=&type=search&limit=100&offset=0');
  assert.deepEqual(searchTypes().map((s) => s.value), ['search', 'tvsearch', 'movie', 'music', 'book']);
});

test('a hit shows indexer, title, size, age, category, peers for torrents and grabs', () => {
  const [u, t] = hitRows([usenet, torrent]);
  assert.equal(u.indexer, 'Mock');
  assert.equal(u.title, 'Arrhub.Test.Show.S01E01.720p');
  assert.equal(u.size, 1288490189);
  assert.equal(u.age, '12 days');
  assert.equal(u.category, 'TV, TV/HD');
  assert.equal(u.peers, '');
  assert.equal(u.grabs, 3);
  assert.equal(t.peers, '12 / 4');
  assert.deepEqual(categoryNames([{ id: 100001 }, { id: 3000, name: 'Audio' }]), ['Audio']);
});

test('hits sort by each column and filter by words in title, indexer and category', () => {
  const rows = hitRows([usenet, torrent]);
  assert.deepEqual(sortHits(rows, 'size', 'desc').map((r) => r.guid), ['t-1', 'arrhub-test-1']);
  assert.deepEqual(sortHits(rows, 'age', 'asc').map((r) => r.guid), ['t-1', 'arrhub-test-1']);
  assert.deepEqual(sortHits(rows, 'grabs', 'desc').map((r) => r.guid), ['arrhub-test-1', 't-1']);
  assert.deepEqual(sortHits(rows, 'peers', 'desc').map((r) => r.guid), ['t-1', 'arrhub-test-1']);
  assert.deepEqual(sortHits(rows, 'title', 'asc').map((r) => r.guid), ['t-1', 'arrhub-test-1']);
  assert.deepEqual(sortHits(rows, 'indexer', 'desc').map((r) => r.guid), ['t-1', 'arrhub-test-1']);
  assert.deepEqual(sortHits(rows, 'category', 'asc').map((r) => r.guid), ['t-1', 'arrhub-test-1']);
  assert.deepEqual(filterHits(rows, 'tv/hd').map((r) => r.guid), ['arrhub-test-1']);
  assert.deepEqual(filterHits(rows, 'tracker 1080p').map((r) => r.guid), ['t-1']);
  assert.equal(filterHits(rows, '').length, 2);
});

test('grab posts the hit to search, download goes through the proxy without the key', () => {
  const [u, t] = hitRows([usenet, torrent]);
  assert.deepEqual(grabCall('/api/i/p/api/v1', u), { method: 'POST', path: '/api/i/p/api/v1/search', body: { guid: 'arrhub-test-1', indexerId: 21 } });
  assert.equal(downloadPath('p', u), '/api/i/p/21/download?link=abc%2Bdef&file=Arrhub.Test.Show');
  assert.equal(downloadPath('p', t), '/api/i/p/9/download?link=x&file=Another');
  assert.equal(downloadPath('p', hitRows([{ ...usenet, downloadUrl: 'magnet:?xt=urn:btih:abc' }])[0]), null);
  assert.equal(downloadPath('p', hitRows([{ ...usenet, downloadUrl: undefined }])[0]), null);
});

test('several hits are grabbed one after another, a failure does not stop the rest', async () => {
  const order: string[] = [];
  let running = 0;
  const results = await grabEach(['a', 'b', 'c'], async (g) => {
    running++;
    assert.equal(running, 1);
    order.push(g);
    await new Promise((r) => setTimeout(r, 1));
    running--;
    if (g === 'b') throw new Error('not in cache');
  });
  assert.deepEqual(order, ['a', 'b', 'c']);
  assert.deepEqual(results, { a: '', b: 'not in cache', c: '' });
});

test('the search texts exist in German', () => {
  useLang('de', germanApps);
  try {
    assert.equal(appMenu('prowlarr')[1].label, 'Suche');
    assert.deepEqual(searchTypes().map((s) => s.name), ['Einfache Suche', 'TV-Suche', 'Filmsuche', 'Musiksuche', 'Buchsuche']);
  } finally {
    useLang('en');
  }
});

test('a download that answers with a redirect is not followed and explains why', async () => {
  const before = globalThis.fetch;
  let asked: RequestInit | undefined;
  globalThis.fetch = (async (_: string, init?: RequestInit) => ((asked = init), { type: 'opaqueredirect', ok: false, status: 0 })) as unknown as typeof fetch;
  try {
    await assert.rejects(saveFile('/api/i/p/21/download?link=x', 'x.nzb'), /redirect/);
    assert.equal(asked?.redirect, 'manual');
  } finally {
    globalThis.fetch = before;
  }
});

test('a release that comes twice is shown once, the first one wins', () => {
  const rows = hitRows([usenet, { ...usenet, title: 'again' }, torrent]);
  assert.deepEqual(rows.map((r) => [r.guid, r.title]), [[usenet.guid, usenet.title], [torrent.guid, torrent.title]]);
});
