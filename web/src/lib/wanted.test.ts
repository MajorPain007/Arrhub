import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchAll, searchSelected, wantedPageCount, wantedRows, wantedUrl, type WantedPage } from './wanted.ts';

test('the list asks the app for monitored items one page at a time, Sonarr with its series', () => {
  assert.equal(wantedUrl('sonarr', 'sonarr', 'missing', 2), '/api/i/sonarr/api/v3/wanted/missing?page=2&pageSize=50&monitored=true&includeSeries=true');
  assert.equal(wantedUrl('sonarr', 'sonarr2', 'cutoff', 1), '/api/i/sonarr2/api/v3/wanted/cutoff?page=1&pageSize=50&monitored=true&includeSeries=true');
  assert.equal(wantedUrl('radarr', 'radarr-4k', 'missing', 1), '/api/i/radarr-4k/api/v3/wanted/missing?page=1&pageSize=50&monitored=true');
});

test('Search selected sends the ids of the episodes or movies', () => {
  assert.deepEqual(searchSelected('sonarr', 's', [3, 4]), { method: 'POST', path: '/api/i/s/api/v3/command', body: { name: 'EpisodeSearch', episodeIds: [3, 4] } });
  assert.deepEqual(searchSelected('radarr', 'r', [8]), { method: 'POST', path: '/api/i/r/api/v3/command', body: { name: 'MoviesSearch', movieIds: [8] } });
});

test('Search all uses the command of the list and the app', () => {
  assert.deepEqual(searchAll('sonarr', 's', 'missing').body, { name: 'MissingEpisodeSearch', monitored: true });
  assert.deepEqual(searchAll('sonarr', 's', 'cutoff').body, { name: 'CutoffUnmetEpisodeSearch', monitored: true });
  assert.deepEqual(searchAll('radarr', 'r', 'missing').body, { name: 'MissingMoviesSearch' });
  assert.deepEqual(searchAll('radarr', 'r', 'cutoff').body, { name: 'CutoffUnmetMoviesSearch' });
  assert.equal(searchAll('radarr', 'r', 'missing').path, '/api/i/r/api/v3/command');
});

test('Sonarr records become rows with series title, episode and air date', () => {
  const page: WantedPage = {
    page: 1,
    pageSize: 50,
    totalRecords: 1,
    records: [{ id: 9, seriesId: 5, seasonNumber: 1, episodeNumber: 2, title: 'Ep', airDateUtc: '2026-11-20T01:00:00Z', series: { title: 'Show' } }],
  };
  assert.deepEqual(wantedRows('sonarr', page), [{ id: 9, title: 'Show', detail: 'S01E02 Ep', date: '2026-11-20T01:00:00Z', seriesId: 5 }]);
});

test('Radarr records become rows with title, year and the best known release date', () => {
  const page: WantedPage = {
    page: 1,
    pageSize: 50,
    totalRecords: 2,
    records: [
      { id: 8, title: 'Film', year: 2024, digitalRelease: '2024-05-01T00:00:00Z', inCinemas: '2024-03-01T00:00:00Z' },
      { id: 9, title: 'Other', year: 2020 },
    ],
  };
  assert.deepEqual(wantedRows('radarr', page), [
    { id: 8, title: 'Film', detail: '2024', date: '2024-05-01T00:00:00Z', movieId: 8 },
    { id: 9, title: 'Other', detail: '2020', date: '', movieId: 9 },
  ]);
});

test('the page count rounds up and is at least one', () => {
  assert.equal(wantedPageCount({ page: 1, pageSize: 50, totalRecords: 0, records: [] }), 1);
  assert.equal(wantedPageCount({ page: 1, pageSize: 50, totalRecords: 101, records: [] }), 3);
});
