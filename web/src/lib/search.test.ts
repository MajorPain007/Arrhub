import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addTargets, libraryCache, moveActive, partialNote, searchHits, focusesSearch } from './search.ts';
import { useLang } from './i18n.ts';
import type { LibItem, SearchList } from './library.ts';
import { germanApps } from '../lang/apps.sample.ts';

const item = (id: number, title: string, year = 2000): LibItem => ({ id, title, year, status: 'ended', monitored: true, added: '', size: 0, profileId: 1, tagIds: [], missing: false, info: '' });

const lists: SearchList[] = [
  { instance: 'sonarr', name: 'Sonarr', type: 'sonarr', items: [item(1, 'The Office', 2005), item(2, 'Office Space Show', 2010), item(3, 'Breaking Bad', 2008)] },
  { instance: 'radarr', name: 'Radarr', type: 'radarr', items: [item(10, 'Office Space', 1999), item(11, 'Inception', 2010), item(12, 'Über den Wolken', 1998)] },
];

test('matches a substring of the title, ignoring case', () => {
  assert.deepEqual(searchHits(lists, 'INCEP').map((h) => h.id), [11]);
  assert.deepEqual(searchHits(lists, 'bad').map((h) => h.title), ['Breaking Bad']);
});

test('a hit carries instance, badge name, type, id, title and year', () => {
  assert.deepEqual(searchHits(lists, 'inception'), [{ instance: 'radarr', name: 'Radarr', type: 'radarr', id: 11, title: 'Inception', year: 2010 }]);
});

test('blank queries give no hits and the query is trimmed', () => {
  assert.deepEqual(searchHits(lists, ''), []);
  assert.deepEqual(searchHits(lists, '   '), []);
  assert.deepEqual(searchHits(lists, '  inception  ').map((h) => h.id), [11]);
});

test('no match gives an empty list', () => {
  assert.deepEqual(searchHits(lists, 'zzzz'), []);
  assert.deepEqual(searchHits([], 'a'), []);
});

test('titles starting with the query come first, each group sorted by title', () => {
  assert.deepEqual(searchHits(lists, 'office').map((h) => h.title), ['Office Space', 'Office Space Show', 'The Office']);
});

test('umlauts and case are compared like localeCompare base sensitivity', () => {
  assert.deepEqual(searchHits(lists, 'über').map((h) => h.id), [12]);
  assert.deepEqual(searchHits(lists, 'ÜBER').map((h) => h.id), [12]);
});

test('same title in two instances gives one hit per instance in list order', () => {
  const two: SearchList[] = [
    { instance: 'sonarr', name: 'Sonarr', type: 'sonarr', items: [item(1, 'Dune', 1984)] },
    { instance: 'radarr', name: 'Radarr', type: 'radarr', items: [item(2, 'Dune', 2021)] },
  ];
  const hits = searchHits(two, 'dune');
  assert.deepEqual(hits.map((h) => [h.instance, h.name, h.year]), [['sonarr', 'Sonarr', 1984], ['radarr', 'Radarr', 2021]]);
});

test('limit caps the total, default is 8', () => {
  const many: SearchList[] = [{ instance: 'a', name: 'A', type: 'sonarr', items: Array.from({ length: 20 }, (_, i) => item(i + 1, `Show ${String(i).padStart(2, '0')}`)) }];
  assert.equal(searchHits(many, 'show').length, 8);
  assert.equal(searchHits(many, 'show', 3).length, 3);
  assert.deepEqual(searchHits(many, 'show', 2).map((h) => h.title), ['Show 00', 'Show 01']);
  assert.equal(searchHits(many, 'show', 50).length, 20);
});

test('moveActive steps through the list and wraps', () => {
  assert.equal(moveActive(-1, 'ArrowDown', 3), 0);
  assert.equal(moveActive(0, 'ArrowDown', 3), 1);
  assert.equal(moveActive(2, 'ArrowDown', 3), 0);
  assert.equal(moveActive(-1, 'ArrowUp', 3), 2);
  assert.equal(moveActive(0, 'ArrowUp', 3), 2);
  assert.equal(moveActive(2, 'ArrowUp', 3), 1);
  assert.equal(moveActive(1, 'ArrowUp', 3), 0);
});

test('moveActive with an empty list has no selection', () => {
  assert.equal(moveActive(-1, 'ArrowDown', 0), -1);
  assert.equal(moveActive(0, 'ArrowUp', 0), -1);
});

test('slash and s focus the search unless typing somewhere', () => {
  assert.equal(focusesSearch({ key: 's', target: null }), true);
  assert.equal(focusesSearch({ key: 's', ctrlKey: true, target: null }), false);
  assert.equal(focusesSearch({ key: '/', target: { tagName: 'BODY' } }), true);
  assert.equal(focusesSearch({ key: '/', target: null }), true);
  assert.equal(focusesSearch({ key: '/', target: { tagName: 'DIV', isContentEditable: false } }), true);
  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) assert.equal(focusesSearch({ key: '/', target: { tagName } }), false, tagName);
  assert.equal(focusesSearch({ key: '/', target: { tagName: 'DIV', isContentEditable: true } }), false);
});

test('slash with a modifier or another key does not focus', () => {
  assert.equal(focusesSearch({ key: '/', ctrlKey: true, target: null }), false);
  assert.equal(focusesSearch({ key: '/', metaKey: true, target: null }), false);
  assert.equal(focusesSearch({ key: '/', altKey: true, target: null }), false);
  assert.equal(focusesSearch({ key: 'a', target: null }), false);
});

test('addTargets offers Sonarr and Radarr with the encoded term', () => {
  const t = addTargets(
    [
      { id: 'sonarr', type: 'sonarr', name: 'Sonarr' },
      { id: 'sab', type: 'sabnzbd', name: 'SAB' },
      { id: 'radarr_4k', type: 'radarr', name: 'Radarr 4K' },
    ],
    '  Foo Bar ',
  );
  assert.deepEqual(t, [
    { instance: 'sonarr', name: 'Sonarr', href: '#/app/sonarr/library/add?q=Foo%20Bar' },
    { instance: 'radarr_4k', name: 'Radarr 4K', href: '#/app/radarr_4k/library/add?q=Foo%20Bar' },
  ]);
});

test('addTargets encodes special characters and skips other types only', () => {
  assert.equal(addTargets([{ id: 'r', type: 'radarr', name: 'R' }], 'a&b#c')[0].href, '#/app/r/library/add?q=a%26b%23c');
  assert.deepEqual(addTargets([{ id: 'p', type: 'prowlarr', name: 'P' }], 'x'), []);
});

test('libraryCache loads once and reuses the result within the ttl', async () => {
  let n = 0;
  let t = 1000;
  const get = libraryCache(async () => ++n, 60000, () => t);
  assert.equal(await get(), 1);
  t += 59999;
  assert.equal(await get(), 1);
  assert.equal(n, 1);
});

test('libraryCache loads again after the ttl', async () => {
  let n = 0;
  let t = 0;
  const get = libraryCache(async () => ++n, 1000, () => t);
  assert.equal(await get(), 1);
  t = 1000;
  assert.equal(await get(), 2);
  assert.equal(n, 2);
});

test('libraryCache shares one load between parallel calls', async () => {
  let n = 0;
  const get = libraryCache(
    async () => {
      n++;
      await new Promise((r) => setTimeout(r, 10));
      return 'x';
    },
    1000,
    () => 0,
  );
  assert.deepEqual(await Promise.all([get(), get(), get()]), ['x', 'x', 'x']);
  assert.equal(n, 1);
});

test('libraryCache passes errors on and does not remember them', async () => {
  let n = 0;
  const get = libraryCache(
    async () => {
      n++;
      if (n === 1) throw new Error('down');
      return n;
    },
    1000,
    () => 0,
  );
  await assert.rejects(get(), /down/);
  assert.equal(await get(), 2);
  assert.equal(await get(), 2);
  assert.equal(n, 2);
});

test('partialNote stays quiet when every library answered and counts the missing ones otherwise', () => {
  assert.equal(partialNote(0, 3), '');
  assert.equal(partialNote(1, 3), 'Connection Lost (1/3)');
  assert.equal(partialNote(1, 1), 'Connection Lost (1/1)');
});

test('hits of the current app come first, each group still sorted as before', () => {
  const both: SearchList[] = [
    { instance: 'a', name: 'A', type: 'sonarr', items: [item(1, 'Dune Show'), item(2, 'Dune')] },
    { instance: 'b', name: 'B', type: 'radarr', items: [item(3, 'Dune: Part Two'), item(4, 'Sand Dune')] },
  ];
  assert.deepEqual(searchHits(both, 'dune').map((h) => h.id), [2, 1, 3, 4]);
  assert.deepEqual(searchHits(both, 'dune', 8, 'b').map((h) => h.id), [3, 4, 2, 1]);
  assert.deepEqual(searchHits(both, 'dune', 2, 'b').map((h) => h.id), [3, 4]);
  assert.deepEqual(searchHits(both, 'dune', 8, 'nope').map((h) => h.id), [2, 1, 3, 4]);
});

test('partialNote speaks German with a German interface', () => {
  useLang('de', germanApps);
  assert.equal(partialNote(1, 3), 'Verbindung unterbrochen (1/3)');
  useLang('en');
});
