import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useLang } from './i18n.ts';
import { bulkDeleteCall, clampTile, factsOf, fanartUrl, progressOf, pinchTile, storedView, views, storedTile, tileRange, wheelTile, bulkDeleteDefaults, bulkEditCall, bulkEditDefaults, filterItems, hasChange, latestHead, jumpTargets, libraryOrder, letterOf, libraryItems, libraryStats, libraryUrls, loadLists, noFilter, rssSyncCall, sortItems, sortOptions, statsText, statuses, updateAllCall, type BulkChange, type LibItem } from './library.ts';

const item = (o: Partial<LibItem>): LibItem => ({
  id: 1, title: 'A', year: 2000, status: 'ended', monitored: true, added: '2020-01-01T00:00:00Z', size: 0, profileId: 1, tagIds: [], missing: false, info: '', episodes: 0, files: 0, overview: '', maker: '', seasons: 0, banner: false, logo: false, next: '', ...o,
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
  assert.deepEqual({ id: a.id, title: a.title, year: a.year, status: a.status, monitored: a.monitored, added: a.added, size: a.size, profileId: a.profileId, tagIds: a.tagIds, missing: a.missing, info: a.info, episodes: a.episodes, files: a.files, overview: a.overview, maker: a.maker, seasons: a.seasons, banner: a.banner, logo: a.logo, next: a.next }, { id: 5, title: 'Show', year: 2010, status: 'continuing', monitored: true, added: '2022-02-02T00:00:00Z', size: 1234, profileId: 3, tagIds: [7], missing: true, info: '8/10', episodes: 10, files: 8, overview: '', maker: '', seasons: 2, banner: false, logo: false, next: '' });
  assert.equal(b.missing, false);
  assert.equal(b.info, '4/4');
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

test('the header shows the latest title, else a loading, error or empty text', () => {
  assert.deepEqual(latestHead('ready', 'Show'), { eyebrow: 'Latest addition', title: 'Show' });
  assert.equal(latestHead('loading').title, 'Loading…');
  assert.equal(latestHead('unreachable').title, 'The libraries could not be loaded');
  assert.equal(latestHead('ready').title, 'Nothing yet');
});

const edit = (type: 'sonarr' | 'radarr', ids: number[], change: BulkChange) => bulkEditCall(type, 'i1', ids, change);
const idKey = (type: 'sonarr' | 'radarr') => (type === 'sonarr' ? 'seriesIds' : 'movieIds');
const editPath = (type: 'sonarr' | 'radarr') => `/api/i/i1/api/v3/${type === 'sonarr' ? 'series' : 'movie'}/editor`;

for (const type of ['sonarr', 'radarr'] as const) {
  const k = idKey(type);
  const exclusionKey = type === 'sonarr' ? 'addImportListExclusion' : 'addImportExclusion';

  test(`${type}: bulk edit is one PUT on the editor path with the ids`, () => {
    assert.deepEqual(edit(type, [1, 2, 3], { monitored: true }), { method: 'PUT', path: editPath(type), body: { [k]: [1, 2, 3], monitored: true } });
  });

  test(`${type}: monitored false stays in the body`, () => {
    assert.deepEqual(edit(type, [4], { monitored: false }).body, { [k]: [4], monitored: false });
  });

  test(`${type}: a profile becomes qualityProfileId`, () => {
    assert.deepEqual(edit(type, [1], { profile: 7 }).body, { [k]: [1], qualityProfileId: 7 });
  });

  test(`${type}: profile 0 counts as not set`, () => {
    assert.deepEqual(edit(type, [1], { profile: 0 }).body, { [k]: [1] });
  });

  test(`${type}: a root folder sends the path and moveFiles false by default`, () => {
    assert.deepEqual(edit(type, [1], { rootFolder: '/tv' }).body, { [k]: [1], rootFolderPath: '/tv', moveFiles: false });
  });

  test(`${type}: a root folder with moveFiles true and false is explicit`, () => {
    assert.deepEqual(edit(type, [1], { rootFolder: '/tv', moveFiles: true }).body, { [k]: [1], rootFolderPath: '/tv', moveFiles: true });
    assert.deepEqual(edit(type, [1], { rootFolder: '/tv', moveFiles: false }).body, { [k]: [1], rootFolderPath: '/tv', moveFiles: false });
  });

  test(`${type}: moveFiles without a root folder is dropped`, () => {
    assert.deepEqual(edit(type, [1], { moveFiles: true }).body, { [k]: [1] });
    assert.deepEqual(edit(type, [1], { rootFolder: '', moveFiles: true, monitored: true }).body, { [k]: [1], monitored: true });
  });

  test(`${type}: tags send the ids and the apply mode`, () => {
    for (const mode of ['add', 'remove', 'replace'] as const) {
      assert.deepEqual(edit(type, [1], { tags: { mode, ids: [2, 5] } }).body, { [k]: [1], tags: [2, 5], applyTags: mode });
    }
  });

  test(`${type}: replacing tags with an empty list clears them`, () => {
    assert.deepEqual(edit(type, [1], { tags: { mode: 'replace', ids: [] } }).body, { [k]: [1], tags: [], applyTags: 'replace' });
  });

  test(`${type}: all fields together land in one body`, () => {
    assert.deepEqual(
      edit(type, [3, 1], { monitored: false, profile: 2, rootFolder: '/m', moveFiles: true, tags: { mode: 'add', ids: [9] } }).body,
      { [k]: [3, 1], monitored: false, qualityProfileId: 2, rootFolderPath: '/m', moveFiles: true, tags: [9], applyTags: 'add' },
    );
  });

  test(`${type}: pairs of fields combine`, () => {
    assert.deepEqual(edit(type, [1], { monitored: true, profile: 4 }).body, { [k]: [1], monitored: true, qualityProfileId: 4 });
    assert.deepEqual(edit(type, [1], { profile: 4, tags: { mode: 'remove', ids: [1] } }).body, { [k]: [1], qualityProfileId: 4, tags: [1], applyTags: 'remove' });
    assert.deepEqual(edit(type, [1], { rootFolder: '/x', tags: { mode: 'add', ids: [1] } }).body, { [k]: [1], rootFolderPath: '/x', moveFiles: false, tags: [1], applyTags: 'add' });
  });

  test(`${type}: an empty change sends only the ids`, () => {
    assert.deepEqual(edit(type, [1], {}).body, { [k]: [1] });
  });

  test(`${type}: ids pass through unchanged, also empty, unordered and duplicated`, () => {
    assert.deepEqual(edit(type, [], { monitored: true }).body, { [k]: [], monitored: true });
    assert.deepEqual(edit(type, [5, 1, 5, 3], { monitored: true }).body, { [k]: [5, 1, 5, 3], monitored: true });
  });

  test(`${type}: the body never carries deleteFiles or undefined keys`, () => {
    const body = edit(type, [1], { monitored: true }).body as Record<string, unknown>;
    assert.equal('deleteFiles' in body, false);
    assert.deepEqual(Object.keys(edit(type, [1], { profile: 0, rootFolder: '' }).body as object), [k]);
  });

  test(`${type}: the instance id is URL-encoded`, () => {
    const seg = type === 'sonarr' ? 'series' : 'movie';
    assert.equal(bulkEditCall(type, 'a b/c', [1], {}).path, `/api/i/a%20b%2Fc/api/v3/${seg}/editor`);
    assert.equal(bulkDeleteCall(type, 'a b/c', [1], false).path, `/api/i/a%20b%2Fc/api/v3/${seg}/editor`);
  });

  test(`${type}: bulk delete is a DELETE with ids and never deletes files`, () => {
    assert.deepEqual(bulkDeleteCall(type, 'i1', [1, 2], false), { method: 'DELETE', path: editPath(type), body: { [k]: [1, 2], deleteFiles: false, [exclusionKey]: false } });
    assert.deepEqual(bulkDeleteCall(type, 'i1', [1, 2], true).body, { [k]: [1, 2], deleteFiles: false, [exclusionKey]: true });
  });

  test(`${type}: bulk delete passes an empty or duplicated id list unchanged`, () => {
    assert.deepEqual(bulkDeleteCall(type, 'i1', [], false).body, { [k]: [], deleteFiles: false, [exclusionKey]: false });
    assert.deepEqual(bulkDeleteCall(type, 'i1', [2, 2, 1], true).body, { [k]: [2, 2, 1], deleteFiles: false, [exclusionKey]: true });
  });
}

test('hasChange is true for a monitored flag, also false', () => {
  assert.equal(hasChange({ monitored: true }), true);
  assert.equal(hasChange({ monitored: false }), true);
});

test('hasChange is true for a profile above zero and a non-empty root folder', () => {
  assert.equal(hasChange({ profile: 1 }), true);
  assert.equal(hasChange({ rootFolder: '/tv' }), true);
});

test('hasChange needs tag ids, except when replacing', () => {
  assert.equal(hasChange({ tags: { mode: 'add', ids: [1] } }), true);
  assert.equal(hasChange({ tags: { mode: 'remove', ids: [1] } }), true);
  assert.equal(hasChange({ tags: { mode: 'replace', ids: [] } }), true);
  assert.equal(hasChange({ tags: { mode: 'add', ids: [] } }), false);
  assert.equal(hasChange({ tags: { mode: 'remove', ids: [] } }), false);
});

test('hasChange is false when nothing would change', () => {
  assert.equal(hasChange({}), false);
  assert.equal(hasChange({ moveFiles: true }), false);
  assert.equal(hasChange({ profile: 0 }), false);
  assert.equal(hasChange({ rootFolder: '' }), false);
  assert.equal(hasChange({ moveFiles: true, profile: 0, rootFolder: '', tags: { mode: 'add', ids: [] } }), false);
});

const rawSeries = (id: number, title: string) => ({ id, title, year: 2010, status: 'continuing', monitored: true, added: '', qualityProfileId: 1, tags: [] as number[], statistics: { sizeOnDisk: 1, episodeCount: 2, episodeFileCount: 2, seasonCount: 1 } });
const rawMovie = (id: number, title: string) => ({ id, title, year: 2012, status: 'released', monitored: true, added: '', qualityProfileId: 1, tags: [] as number[], hasFile: true, sizeOnDisk: 5 });

test('loadLists fetches the library of every Sonarr and Radarr instance in order', async () => {
  const calls: string[] = [];
  const data: Record<string, unknown[]> = {
    '/api/i/sonarr/api/v3/series': [rawSeries(1, 'Show')],
    '/api/i/radarr/api/v3/movie': [rawMovie(2, 'Film')],
  };
  const get = async (url: string) => {
    calls.push(url);
    return data[url] as never[];
  };
  const r = await loadLists(
    [
      { id: 'sonarr', type: 'sonarr', name: 'Sonarr' },
      { id: 'sab', type: 'sabnzbd', name: 'SAB' },
      { id: 'radarr', type: 'radarr', name: 'Radarr' },
    ],
    get,
  );
  assert.deepEqual(calls.sort(), ['/api/i/radarr/api/v3/movie', '/api/i/sonarr/api/v3/series']);
  assert.equal(r.failed, 0);
  assert.deepEqual(r.lists.map((l) => [l.instance, l.name, l.type]), [['sonarr', 'Sonarr', 'sonarr'], ['radarr', 'Radarr', 'radarr']]);
  assert.deepEqual(r.lists[0].items, libraryItems('sonarr', [rawSeries(1, 'Show')]));
  assert.deepEqual(r.lists[1].items, libraryItems('radarr', [rawMovie(2, 'Film')]));
});

test('loadLists keeps the other instances when one fails and counts it', async () => {
  const get = async (url: string) => {
    if (url.includes('/sonarr/')) throw new Error('down');
    return [rawMovie(2, 'Film')] as never[];
  };
  const r = await loadLists(
    [
      { id: 'sonarr', type: 'sonarr', name: 'Sonarr' },
      { id: 'radarr', type: 'radarr', name: 'Radarr' },
    ],
    get,
  );
  assert.equal(r.failed, 1);
  assert.equal(r.lists.length, 2);
  assert.deepEqual(r.lists[0], { instance: 'sonarr', name: 'Sonarr', type: 'sonarr', items: [] });
  assert.equal(r.lists[1].items[0].title, 'Film');
});

test('loadLists without library instances makes no request', async () => {
  let n = 0;
  const r = await loadLists([{ id: 'sab', type: 'sabnzbd', name: 'SAB' }], async () => {
    n++;
    return [] as never[];
  });
  assert.deepEqual(r, { lists: [], failed: 0 });
  assert.equal(n, 0);
});

test('loadLists counts every failure', async () => {
  const r = await loadLists(
    [
      { id: 'a', type: 'sonarr', name: 'A' },
      { id: 'b', type: 'radarr', name: 'B' },
    ],
    async () => {
      throw new Error('x');
    },
  );
  assert.equal(r.failed, 2);
  assert.deepEqual(r.lists.map((l) => l.items), [[], []]);
});

test('update all refreshes every series', () => {
  assert.deepEqual(updateAllCall('sonarr', 'sonarr'), { method: 'POST', path: '/api/i/sonarr/api/v3/command', body: { name: 'RefreshSeries' } });
});

test('update all refreshes every movie', () => {
  assert.deepEqual(updateAllCall('radarr', 'radarr'), { method: 'POST', path: '/api/i/radarr/api/v3/command', body: { name: 'RefreshMovie' } });
});

test('update all sends no ids so that everything is refreshed', () => {
  for (const type of ['sonarr', 'radarr'] as const) {
    assert.deepEqual(Object.keys(updateAllCall(type, 'x').body as object), ['name']);
  }
});

test('update all encodes the instance id', () => {
  assert.equal(updateAllCall('sonarr', 'a b').path, '/api/i/a%20b/api/v3/command');
  assert.equal(updateAllCall('radarr', 'a b').path, '/api/i/a%20b/api/v3/command');
});

test('rss sync posts the command to the instance', () => {
  assert.deepEqual(rssSyncCall('sonarr'), { method: 'POST', path: '/api/i/sonarr/api/v3/command', body: { name: 'RssSync' } });
  assert.deepEqual(Object.keys(rssSyncCall('radarr').body as object), ['name']);
});

test('rss sync encodes the instance id', () => {
  assert.equal(rssSyncCall('a b').path, '/api/i/a%20b/api/v3/command');
});

test('sort options list the fields of the original per type', () => {
  assert.equal(sortOptions('sonarr').length, 17);
  assert.equal(sortOptions('radarr')[0].key, 'monitored');
  assert.deepEqual(sortOptions('sonarr').slice(1, 3), [{ key: 'title', label: 'Title' }, { key: 'network', label: 'Network' }]);
});

test('series without statistics have no episodes and no files', () => {
  const [a] = libraryItems('sonarr', [{ id: 1, title: 'X', year: 0, status: 'upcoming', monitored: true, added: '', qualityProfileId: 1, tags: [] }]);
  assert.equal(a.episodes, 0);
  assert.equal(a.files, 0);
});

test('movies have no episodes and one file only when present', () => {
  const [a, b] = libraryItems('radarr', [
    { id: 1, title: 'A', year: 2010, status: 'released', monitored: true, added: '', qualityProfileId: 4, tags: [], hasFile: true, sizeOnDisk: 9 },
    { id: 2, title: 'B', year: 2010, status: 'released', monitored: true, added: '', qualityProfileId: 4, tags: [], hasFile: false },
  ]);
  assert.deepEqual([a.episodes, a.files, b.episodes, b.files], [0, 1, 0, 0]);
});

test('library stats add up titles, episodes, files and size', () => {
  const l = [item({ id: 1, episodes: 10, files: 8, size: 100 }), item({ id: 2, episodes: 4, files: 4, size: 50 })];
  assert.deepEqual(libraryStats(l), { titles: 2, episodes: 14, files: 12, size: 150, ended: l.filter((i) => i.status === 'ended').length, continuing: l.filter((i) => i.status === 'continuing').length, monitored: l.filter((i) => i.monitored).length, unmonitored: l.filter((i) => !i.monitored).length });
  assert.deepEqual(libraryStats([]), { titles: 0, episodes: 0, files: 0, size: 0, ended: 0, continuing: 0, monitored: 0, unmonitored: 0 });
});

test('stats text for series lists series, episodes, files and size', () => {
  assert.equal(statsText('sonarr', { titles: 12, episodes: 340, files: 300, size: 21 * (1 << 30), ended: 0, continuing: 0, monitored: 0, unmonitored: 0 }), '12 series · 0 ended · 0 continuing · 0 monitored · 0 unmonitored · 340 episodes · 300 files · 21.0 GB');
  assert.equal(statsText('sonarr', { titles: 1, episodes: 1, files: 1, size: 5 * (1 << 20), ended: 0, continuing: 0, monitored: 0, unmonitored: 0 }), '1 series · 0 ended · 0 continuing · 0 monitored · 0 unmonitored · 1 episode · 1 file · 5.0 MB');
  assert.equal(statsText('sonarr', { titles: 0, episodes: 0, files: 0, size: 0, ended: 0, continuing: 0, monitored: 0, unmonitored: 0 }), '0 series · 0 ended · 0 continuing · 0 monitored · 0 unmonitored · 0 episodes · 0 files · 0 B');
});

test('stats text for movies lists movies, files and size', () => {
  assert.equal(statsText('radarr', { titles: 5, episodes: 0, files: 4, size: 3 * (1 << 30), ended: 0, continuing: 0, monitored: 0, unmonitored: 0 }), '5 movies · 4 movie files · 0 monitored · 0 unmonitored · 3.0 GB');
  assert.equal(statsText('radarr', { titles: 1, episodes: 0, files: 1, size: 1 << 30, ended: 0, continuing: 0, monitored: 0, unmonitored: 0 }), '1 movie · 1 movie file · 0 monitored · 0 unmonitored · 1.0 GB');
  assert.equal(statsText('radarr', { titles: 0, episodes: 0, files: 0, size: 0, ended: 0, continuing: 0, monitored: 0, unmonitored: 0 }), '0 movies · 0 movie files · 0 monitored · 0 unmonitored · 0 B');
});

test('letterOf takes the first letter in capitals without accents', () => {
  assert.equal(letterOf('Breaking Bad'), 'B');
  assert.equal(letterOf('abbott'), 'A');
  assert.equal(letterOf('  Simpsons'), 'S');
  assert.equal(letterOf('Ärzte'), 'A');
  assert.equal(letterOf('élan'), 'E');
});

test('letterOf maps digits, punctuation and empty titles to #', () => {
  assert.equal(letterOf('24'), '#');
  assert.equal(letterOf('(500) Days'), '#');
  assert.equal(letterOf("'Allo"), '#');
  assert.equal(letterOf(''), '#');
  assert.equal(letterOf('   '), '#');
  assert.equal(letterOf('日本'), '#');
});

test('jump targets list # and A to Z and point at the first title of each letter', () => {
  const l = [item({ id: 1, title: '24' }), item({ id: 2, title: 'Abbott' }), item({ id: 3, title: 'Ärzte' }), item({ id: 4, title: 'Breaking Bad' }), item({ id: 5, title: 'Zorro' })];
  const t = jumpTargets(l);
  assert.deepEqual(t.map((x) => x.letter), ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']);
  assert.equal(t.length, 27);
  const byLetter = Object.fromEntries(t.map((x) => [x.letter, x.id]));
  assert.equal(byLetter['#'], 1);
  assert.equal(byLetter.A, 2);
  assert.equal(byLetter.B, 4);
  assert.equal(byLetter.Z, 5);
  assert.equal(byLetter.C, null);
});

test('jump targets keep the given order, so a descending list jumps to the first one seen', () => {
  const l = [item({ id: 9, title: 'Zorro' }), item({ id: 5, title: 'Breaking Bad' }), item({ id: 3, title: 'Abbott' }), item({ id: 2, title: 'Ärzte' }), item({ id: 1, title: '24' })];
  const byLetter = Object.fromEntries(jumpTargets(l).map((x) => [x.letter, x.id]));
  assert.equal(byLetter.A, 3);
  assert.equal(byLetter.B, 5);
  assert.equal(byLetter['#'], 1);
  assert.deepEqual(l.map((i) => i.id), [9, 5, 3, 2, 1]);
});

test('jump targets of an empty list are all null', () => {
  const t = jumpTargets([]);
  assert.equal(t.length, 27);
  assert.ok(t.every((x) => x.id === null));
});

test('bulk edit never moves files unless asked', () => {
  assert.deepEqual(bulkEditDefaults(), { moveFiles: false });
});

test('bulk delete never adds an exclusion unless asked', () => {
  assert.deepEqual(bulkDeleteDefaults(), { exclusion: false });
});

test('series without episodes show 0/0', () => {
  const [a] = libraryItems('sonarr', [{ id: 1, title: 'X', year: 0, status: 'upcoming', monitored: true, added: '', qualityProfileId: 1, tags: [] }]);
  assert.equal(a.info, '0/0');
});

test('the compact series info has no words', () => {
  const [a] = libraryItems('sonarr', [{ id: 1, title: 'X', year: 0, status: 'ended', monitored: true, added: '', qualityProfileId: 1, tags: [], statistics: { episodeCount: 12, episodeFileCount: 3, seasonCount: 3 } }]);
  assert.match(a.info, /^\d+\/\d+$/);
  assert.equal(a.info, '3/12');
});

test('the tile size is clamped to a range and a bad stored value gives the default', () => {
  assert.equal(clampTile(1), tileRange.min);
  assert.equal(clampTile(9999), tileRange.max);
  assert.equal(clampTile(150.4), 150);
  assert.equal(storedTile('200', 130), 200);
  assert.equal(storedTile('5', 130), tileRange.min);
  assert.equal(storedTile('abc', 130), 130);
  assert.equal(storedTile(null, 104), 104);
});

test('wheel and pinch change the size in the right direction and stay in range', () => {
  assert.ok(wheelTile(130, -100, 0) > 130);
  assert.ok(wheelTile(130, 100, 0) < 130);
  assert.equal(wheelTile(130, 0, 0), 130);
  assert.equal(wheelTile(tileRange.max, -500, 0), tileRange.max);
  assert.equal(wheelTile(tileRange.min, 500, 0), tileRange.min);
  assert.ok(wheelTile(130, -3, 1) > wheelTile(130, -3, 0));
  assert.equal(pinchTile(100, 100, 200), 200);
  assert.equal(pinchTile(100, 100, 50), tileRange.min);
  assert.equal(pinchTile(300, 100, 900), tileRange.max);
});

test('overview, network or studio and season count come from the list', () => {
  const [s] = libraryItems('sonarr', [{ id: 1, title: 'X', year: 0, status: 'ended', monitored: true, added: '', qualityProfileId: 1, tags: [], overview: 'Plot', network: 'HBO', statistics: { seasonCount: 3 } }]);
  assert.deepEqual([s.overview, s.maker, s.seasons], ['Plot', 'HBO', 3]);
  const [m] = libraryItems('radarr', [{ id: 2, title: 'Y', year: 1999, status: 'released', monitored: true, added: '', qualityProfileId: 1, tags: [], overview: 'Plot', studio: 'Warner' }]);
  assert.deepEqual([m.overview, m.maker, m.seasons], ['Plot', 'Warner', 0]);
});

test('a long overview is cut so a large library stays small', () => {
  const [s] = libraryItems('radarr', [{ id: 2, title: 'Y', year: 1999, status: 'released', monitored: true, added: '', qualityProfileId: 1, tags: [], overview: 'x'.repeat(5000) }]);
  assert.ok(s.overview.length <= 400);
});

test('the views are table, posters, overview, fanart, banner, glass, flip and shelf; anything else falls back to table', () => {
  assert.deepEqual(views.map((v) => v.key), ['table', 'grid', 'overview', 'fanart', 'banner', 'glass', 'flip', 'shelf']);
  assert.deepEqual(views.map((v) => v.label), ['Table', 'Posters', 'Overview', 'Fanart', 'Banner', 'Glass', 'Flip', 'Shelf']);
  for (const v of views) assert.equal(storedView(v.key), v.key);
  assert.equal(storedView('x'), 'table');
  assert.equal(storedView(null), 'table');
});

test('fanart comes from the MediaCover proxy in the 360 size', () => {
  assert.equal(fanartUrl('s 1', 7), '/api/i/s%201/MediaCover/7/fanart-360.jpg');
});

test('overview facts list studio, seasons, year, profile and size and skip empty ones', () => {
  const s = item({ maker: 'HBO', seasons: 3, year: 2008, size: 2 * 1024 ** 3 });
  assert.deepEqual(factsOf('sonarr', s, 'HD-1080p').slice(0, 4), ['HBO', '3 seasons', '2008', 'HD-1080p']);
  assert.equal(factsOf('sonarr', s, 'HD-1080p').length, 5);
  assert.deepEqual(factsOf('sonarr', item({ seasons: 1, year: 0 })), ['1 season']);
  assert.deepEqual(factsOf('radarr', item({ maker: 'Warner', seasons: 4, year: 1999 }), undefined), ['Warner', '1999']);
  assert.deepEqual(factsOf('radarr', item({ year: 0 })), []);
});

test('overview progress says episodes for series and the file quality for movies', () => {
  assert.equal(progressOf('sonarr', item({ files: 8, episodes: 10 })), '8 of 10 episodes');
  assert.equal(progressOf('radarr', item({ info: 'Bluray-1080p' })), 'Bluray-1080p');
});

test('the library order lists ids by title ascending like the title sort', () => {
  const raw = [{ id: 3, title: 'banana' }, { id: 1, title: 'Cherry' }, { id: 2, title: 'Apple' }];
  assert.deepEqual(libraryOrder(raw), [2, 3, 1]);
  assert.deepEqual(libraryOrder([]), []);
  assert.deepEqual(raw.map((r) => r.id), [3, 1, 2]);
});

test('library texts follow the language with German plurals', () => {
  useLang('de');
  try {
    const stats = { titles: 1, episodes: 2, files: 1, size: 0, ended: 0, continuing: 1, monitored: 1, unmonitored: 0 };
    assert.equal(statsText('sonarr', stats), '1 Serie · 0 beendet · 1 fortlaufend · 1 überwacht · 0 nicht überwacht · 2 Episoden · 1 Datei · 0 B');
    assert.equal(statsText('radarr', { ...stats, titles: 3, files: 2 }), '3 Filme · 2 Filmdateien · 1 überwacht · 0 nicht überwacht · 0 B');
    assert.deepEqual(sortOptions('radarr').slice(0, 3).map((o) => o.label), ['Überwacht/Status', 'Titel', 'Studio']);
    assert.deepEqual(views.slice(0, 2).map((v) => v.label), ['Tabelle', 'Poster']);
  } finally {
    useLang('en');
  }
});
