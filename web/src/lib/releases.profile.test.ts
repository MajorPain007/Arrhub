import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profileScores } from './releases.ts';

const api = '/api/i/sonarr/api/v3';

function fake(table: Record<string, unknown>) {
  const asked: string[] = [];
  return { asked, get: async (url: string) => (asked.push(url), table[url] ?? Promise.reject(new Error(`unexpected ${url}`))) };
}

const profile = { formatItems: [{ format: 4, score: 100 }, { format: 5, score: -20 }] };

test('an episode search reads the episode, its series and the profile', async () => {
  const f = fake({ [`${api}/episode/9`]: { seriesId: 3 }, [`${api}/series/3`]: { qualityProfileId: 7 }, [`${api}/qualityprofile/7`]: profile });
  const m = await profileScores(f.get, 'sonarr', { kind: 'episode', id: 9 });
  assert.deepEqual([...m], [[4, 100], [5, -20]]);
  assert.deepEqual(f.asked, [`${api}/episode/9`, `${api}/series/3`, `${api}/qualityprofile/7`]);
});

test('a season search skips the episode', async () => {
  const f = fake({ [`${api}/series/3`]: { qualityProfileId: 7 }, [`${api}/qualityprofile/7`]: profile });
  assert.equal((await profileScores(f.get, 'sonarr', { kind: 'season', seriesId: 3, season: 2 })).get(4), 100);
  assert.equal(f.asked.length, 2);
});

test('a movie search reads the movie', async () => {
  const f = fake({ '/api/i/radarr/api/v3/movie/5': { qualityProfileId: 2 }, '/api/i/radarr/api/v3/qualityprofile/2': profile });
  assert.equal((await profileScores(f.get, 'radarr', { kind: 'movie', id: 5 })).get(5), -20);
});

test('a failing lookup rejects so the caller can fall back to names only', async () => {
  await assert.rejects(profileScores(fake({}).get, 'radarr', { kind: 'movie', id: 5 }));
});
