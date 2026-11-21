import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addedStatus, filterItems, latestHead, libraryItems, libraryUrls, newest, noFilter, sortItems, statuses, type LibItem } from './library.ts';

const item = (o: Partial<LibItem>): LibItem => ({
  id: 1, title: 'A', year: 2000, status: 'ended', monitored: true, added: '2020-01-01T00:00:00Z', size: 0, profileId: 1, tagIds: [], missing: false, info: '', ...o,
});

const list: LibItem[] = [
  item({ id: 1, title: 'Breaking Bad', year: 2008, status: 'ended', monitored: true, added: '2021-03-01T00:00:00Z', size: 500, profileId: 1, tagIds: [1] }),
  item({ id: 2, title: 'Abbott Elementary', year: 2021, status: 'continuing', monitored: true, added: '2023-05-01T00:00:00Z', size: 900, profileId: 2, tagIds: [1, 2], missing: true }),
  item({ id: 3, title: "Grey's Anatomy", year: 2005, status: 'continuing', monitored: false, added: '2022-01-01T00:00:00Z', size: 100, profileId: 1, tagIds: [], missing: true }),
  item({ id: 4, title: 'The Simpsons', year: 1989, status: 'continuing', monitored: false, added: '2019-01-01T00:00:00Z', size: 700, profileId: 2, tagIds: [2] }),
];
const ids = (l: LibItem[]) => l.map((i) => i.id);

test('urls ask for the list, profiles and tags of the instance', () => {
  assert.deepEqual(libraryUrls('sonarr', 'sonarr-4k'), { items: '/api/i/sonarr-4k/api/v3/series', profiles: '/api/i/sonarr-4k/api/v3/qualityprofile', tags: '/api/i/sonarr-4k/api/v3/tag' });
  assert.equal(libraryUrls('radarr', 'radarr').items, '/api/i/radarr/api/v3/movie');
});

test('series become items with size, missing episodes and a summary', () => {
  const [a, b] = libraryItems('sonarr', [
    { id: 5, title: 'Show', year: 2010, status: 'continuing', monitored: true, added: '2022-02-02T00:00:00Z', qualityProfileId: 3, tags: [7], statistics: { sizeOnDisk: 1234, episodeCount: 10, episodeFileCount: 8, seasonCount: 2 } },
    { id: 6, title: 'Done', year: 2011, status: 'ended', monitored: false, added: '', qualityProfileId: 3, tags: [], statistics: { sizeOnDisk: 0, episodeCount: 4, episodeFileCount: 4, seasonCount: 1 } },
  ]);
  assert.deepEqual(a, { id: 5, title: 'Show', year: 2010, status: 'continuing', monitored: true, added: '2022-02-02T00:00:00Z', size: 1234, profileId: 3, tagIds: [7], missing: true, info: '2 seasons · 8/10 episodes' });
  assert.equal(b.missing, false);
  assert.equal(b.info, '1 season · 4/4 episodes');
});

test('series without statistics still become items', () => {
  const [a] = libraryItems('sonarr', [{ id: 1, title: 'X', year: 0, status: 'upcoming', monitored: true, added: '', qualityProfileId: 1, tags: [] }]);
  assert.equal(a.size, 0);
  assert.equal(a.missing, false);
});

test('movies become items with file quality or Missing', () => {
  const [a, b] = libraryItems('radarr', [
    { id: 1, title: 'Inception', year: 2010, status: 'released', monitored: true, added: '2022-01-01T00:00:00Z', qualityProfileId: 4, tags: [], hasFile: true, sizeOnDisk: 99, movieFile: { quality: { quality: { name: 'Bluray-1080p' } } } },
    { id: 2, title: 'Gone', year: 2012, status: 'released', monitored: true, added: '', qualityProfileId: 4, tags: [], hasFile: false, sizeOnDisk: 0 },
  ]);
  assert.equal(a.info, 'Bluray-1080p');
  assert.equal(a.size, 99);
  assert.equal(a.missing, false);
  assert.equal(b.info, 'Missing');
  assert.equal(b.missing, true);
  const [c] = libraryItems('radarr', [{ id: 3, title: 'Soon', year: 2030, status: 'announced', monitored: true, added: '', qualityProfileId: 4, tags: [], hasFile: false }]);
  assert.equal(c.missing, false);
});

test('no filter keeps everything', () => {
  assert.deepEqual(ids(filterItems(list, noFilter)), [1, 2, 3, 4]);
});

test('search matches the title without regard to case and surrounding spaces', () => {
  assert.deepEqual(ids(filterItems(list, { ...noFilter, query: '  SIMP ' })), [4]);
  assert.deepEqual(ids(filterItems(list, { ...noFilter, query: "grey's" })), [3]);
  assert.deepEqual(ids(filterItems(list, { ...noFilter, query: 'zzz' })), []);
});

test('each filter narrows on its own', () => {
  assert.deepEqual(ids(filterItems(list, { ...noFilter, monitored: 'yes' })), [1, 2]);
  assert.deepEqual(ids(filterItems(list, { ...noFilter, monitored: 'no' })), [3, 4]);
  assert.deepEqual(ids(filterItems(list, { ...noFilter, missing: true })), [2, 3]);
  assert.deepEqual(ids(filterItems(list, { ...noFilter, status: 'ended' })), [1]);
  assert.deepEqual(ids(filterItems(list, { ...noFilter, profile: 2 })), [2, 4]);
  assert.deepEqual(ids(filterItems(list, { ...noFilter, tag: 2 })), [2, 4]);
});

test('search, filters and sorting combine', () => {
  const f = { ...noFilter, monitored: 'yes' as const, status: 'continuing', tag: 1 };
  assert.deepEqual(ids(filterItems(list, f)), [2]);
  assert.deepEqual(ids(filterItems(list, { ...f, query: 'break' })), []);
  const narrowed = filterItems(list, { ...noFilter, profile: 2 });
  assert.deepEqual(ids(sortItems(narrowed, 'size', 'desc')), [2, 4]);
});

test('sorting by title ignores case and accents, by year, added and size in both directions', () => {
  assert.deepEqual(ids(sortItems(list, 'title', 'asc')), [2, 1, 3, 4]);
  assert.deepEqual(ids(sortItems(list, 'title', 'desc')), [4, 3, 1, 2]);
  assert.deepEqual(ids(sortItems(list, 'year', 'asc')), [4, 3, 1, 2]);
  assert.deepEqual(ids(sortItems(list, 'added', 'desc')), [2, 3, 1, 4]);
  assert.deepEqual(ids(sortItems(list, 'size', 'asc')), [3, 1, 4, 2]);
  assert.deepEqual(ids(sortItems([item({ id: 1, title: 'zebra' }), item({ id: 2, title: 'Álpha' }), item({ id: 3, title: 'beta' })], 'title', 'asc')), [2, 3, 1]);
});

test('sorting does not change the given list', () => {
  const copy = [...list];
  sortItems(list, 'size', 'desc');
  assert.deepEqual(list, copy);
});

test('statuses lists each status once, sorted', () => {
  assert.deepEqual(statuses(list), ['continuing', 'ended']);
});

test('newest takes the latest additions over all libraries and keeps where each one lives', () => {
  const a = [item({ id: 1, title: 'Old', added: '2020-01-01T00:00:00Z' }), item({ id: 2, title: 'Mid', added: '2022-05-01T00:00:00Z' })];
  const b = [item({ id: 7, title: 'New', added: '2024-02-01T00:00:00Z' }), item({ id: 8, title: 'None', added: '' })];
  const got = newest([{ instance: 'sonarr', items: a }, { instance: 'radarr', items: b }], 3);
  assert.deepEqual(got.map((i) => [i.instance, i.id, i.title]), [['radarr', 7, 'New'], ['sonarr', 2, 'Mid'], ['sonarr', 1, 'Old']]);
  assert.deepEqual(newest([], 5), []);
  assert.equal(newest([{ instance: 'x', items: a }], 1).length, 1);
});

test('the header shows the latest title, else a loading, error or empty text', () => {
  assert.deepEqual(latestHead('ready', 'Show'), { eyebrow: 'Latest addition', title: 'Show' });
  assert.equal(latestHead('loading').title, 'Loading…');
  assert.equal(latestHead('unreachable').title, 'The libraries could not be loaded');
  assert.equal(latestHead('ready').title, 'Nothing yet');
});

test('the libraries count as unreachable only when every instance failed', () => {
  assert.equal(addedStatus(2, 2), 'unreachable');
  assert.equal(addedStatus(2, 1), 'ready');
  assert.equal(addedStatus(0, 0), 'ready');
  assert.equal(addedStatus(2, 0), 'ready');
});
