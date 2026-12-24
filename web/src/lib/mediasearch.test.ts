import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Instance } from './instances.ts';
import { inLibrary, isAnime, mergeFound, searchMedia, suggested } from './mediasearch.ts';

const app = (id: string, type: string, name = id): Instance => ({ id, type, name, short: '', url: '', source: 'file', locked: false, hideCalendar: false, hideDashboard: false });
const tv = app('tv', 'sonarr', 'Sonarr');
const anime = app('sonarr_as', 'sonarr', 'Sonarr Anime');
const films = app('films', 'radarr', 'Radarr');
const show = (title: string, tvdbId: number, more = {}) => ({ title, tvdbId, year: 2000, ...more });
const film = (title: string, tmdbId: number, more = {}) => ({ title, tmdbId, year: 2000, ...more });

test('anime is recognised by its genre or as a Japanese animation', () => {
  assert.equal(isAnime({ genres: ['Action', 'Anime'] }), true);
  assert.equal(isAnime({ genres: ['Animation'], originalLanguage: { name: 'Japanese' } }), true);
  assert.equal(isAnime({ genres: ['Animation'], originalLanguage: { name: 'English' } }), false);
  assert.equal(isAnime({ genres: ['Drama'], originalLanguage: { name: 'Japanese' } }), false);
  assert.equal(isAnime({}), false);
});

test('the same title of several instances is one result with a choice per instance', () => {
  const found = mergeFound('x', [{ instance: tv, raw: [show('A', 1)] }, { instance: anime, raw: [show('A', 1, { id: 9 })] }, { instance: films, raw: [film('A', 1)] }]);
  assert.deepEqual(found.map((f) => [f.key, f.choices.map((c) => c.instance.id)]), [['sonarr/1', ['tv', 'sonarr_as']], ['radarr/1', ['films']]]);
  assert.equal(inLibrary(found[0])?.instance.id, 'sonarr_as');
  assert.equal(inLibrary(found[1]), undefined);
});

test('the anime instance is suggested for anime only, whatever the order of the instances', () => {
  for (const order of [[tv, anime], [anime, tv]]) {
    const [a, b] = mergeFound('x', order.map((instance) => ({ instance, raw: [show('A', 1, { genres: ['Anime'] }), show('B', 2)] })));
    assert.equal(suggested(a).instance.id, 'sonarr_as');
    assert.equal(suggested(b).instance.id, 'tv');
  }
  assert.equal(suggested(mergeFound('x', [{ instance: tv, raw: [show('A', 1, { genres: ['Anime'] })] }])[0]).instance.id, 'tv');
  assert.equal(suggested(mergeFound('x', [{ instance: anime, raw: [show('B', 2)] }])[0]).instance.id, 'sonarr_as');
});

test('exact titles come first, then films and series take turns, at most 20', () => {
  const found = mergeFound(' Dune ', [
    { instance: tv, raw: [show('Dune Prophecy', 1), show('Dune World', 2)] },
    { instance: films, raw: [film('Dune Part Two', 1), film('dune', 2)] },
  ]);
  assert.deepEqual(found.map((f) => f.title), ['dune', 'Dune Prophecy', 'Dune Part Two', 'Dune World']);
  assert.equal(mergeFound('x', [{ instance: tv, raw: Array.from({ length: 50 }, (_, n) => show(`S${n}`, n + 1)) }]).length, 20);
});

test('only Sonarr and Radarr are asked, an unreachable one is named and the rest still counts', async () => {
  const urls: string[] = [];
  const { found, failed } = await searchMedia([tv, app('sab', 'sabnzbd'), films], ' a&b ', async (url) => {
    urls.push(url);
    if (url.includes('/tv/')) throw new Error('down');
    return [film('A', 1)];
  });
  assert.deepEqual(urls, ['/api/i/tv/api/v3/series/lookup?term=a%26b', '/api/i/films/api/v3/movie/lookup?term=a%26b']);
  assert.deepEqual(found.map((f) => f.key), ['radarr/1']);
  assert.deepEqual(failed.map((f) => [f.name, (f.reason as Error).message]), [['Sonarr', 'down']]);
});
