import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateText } from './format.ts';
import { sizeText } from './format.ts';
import {
  removeDefaults, removeCalls, removeMethods, isPending, grabCalls, isUnknown, visibleItems,
  queueFields, defaultQueueFields, storedQueueFields, queueFieldsKey, queueUnknownKey, storedShowUnknown,
  fieldText, duration, type QueueItem,
} from './activity.ts';

const base: QueueItem = { key: 'k', instance: 'sonarr', type: 'sonarr', title: 'Show', size: 0, left: 0, progress: 0, timeLeft: 0, status: '', warnings: [] };
const q = '/api/i/sonarr/api/v3/queue';

test('remove defaults', () => {
  assert.deepEqual(removeDefaults(), { method: 'removeFromClient', blocklist: 'none', deleteFiles: false });
});

test('one queue id is deleted with all four flags in order', () => {
  assert.deepEqual(removeCalls([{ ...base, queueIds: [5] }], 'removeFromClient', 'none'), [
    { method: 'DELETE', path: `${q}/5?removeFromClient=true&blocklist=false&skipRedownload=false&changeCategory=false` },
  ]);
});

test('method and blocklist mapping', () => {
  const item = { ...base, queueIds: [5] };
  const path = (m: 'removeFromClient' | 'changeCategory' | 'ignore', b: 'none' | 'search' | 'only') => removeCalls([item], m, b)[0].path;
  assert.equal(path('changeCategory', 'search'), `${q}/5?removeFromClient=false&blocklist=true&skipRedownload=false&changeCategory=true`);
  assert.equal(path('ignore', 'only'), `${q}/5?removeFromClient=false&blocklist=true&skipRedownload=true&changeCategory=false`);
  assert.equal(path('ignore', 'none'), `${q}/5?removeFromClient=false&blocklist=false&skipRedownload=false&changeCategory=false`);
  assert.equal(path('removeFromClient', 'only'), `${q}/5?removeFromClient=true&blocklist=true&skipRedownload=true&changeCategory=false`);
});

test('several ids of one instance, also from several rows, become one bulk call', () => {
  assert.deepEqual(removeCalls([{ ...base, queueIds: [5, 6] }, { ...base, key: 'k2', queueIds: [9] }], 'ignore', 'none'), [
    { method: 'DELETE', path: `${q}/bulk?removeFromClient=false&blocklist=false&skipRedownload=false&changeCategory=false`, body: { ids: [5, 6, 9] } },
  ]);
});

test('a multi selection over two instances gives two calls in order of first appearance', () => {
  const calls = removeCalls([
    { ...base, instance: 'radarr', type: 'radarr', queueIds: [3] },
    { ...base, queueIds: [5, 6] },
    { ...base, key: 'k3', instance: 'radarr', type: 'radarr', queueIds: [4] },
  ], 'removeFromClient', 'search');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], { method: 'DELETE', path: '/api/i/radarr/api/v3/queue/bulk?removeFromClient=true&blocklist=true&skipRedownload=false&changeCategory=false', body: { ids: [3, 4] } });
  assert.deepEqual(calls[1], { method: 'DELETE', path: `${q}/bulk?removeFromClient=true&blocklist=true&skipRedownload=false&changeCategory=false`, body: { ids: [5, 6] } });
});

test('items without queue ids are ignored and the instance id is escaped', () => {
  assert.deepEqual(removeCalls([{ ...base, type: 'sabnzbd' }], 'ignore', 'none'), []);
  assert.equal(removeCalls([{ ...base, instance: 'my sonarr', queueIds: [1] }], 'ignore', 'none')[0].path.startsWith('/api/i/my%20sonarr/api/v3/queue/1?'), true);
});

test('change category is offered only when every arr item allows it', () => {
  const ok = { ...base, queueIds: [1], canChangeCategory: true };
  assert.deepEqual(removeMethods([ok]), ['removeFromClient', 'changeCategory', 'ignore']);
  assert.deepEqual(removeMethods([ok, { ...base, queueIds: [2], canChangeCategory: false }]), ['removeFromClient', 'ignore']);
  assert.deepEqual(removeMethods([ok, { ...base, queueIds: [2] }]), ['removeFromClient', 'ignore']);
  assert.deepEqual(removeMethods([{ ...base, type: 'sabnzbd', canChangeCategory: true }]), ['removeFromClient', 'ignore']);
  assert.deepEqual(removeMethods([]), ['removeFromClient', 'ignore']);
  assert.deepEqual(removeMethods([ok, { ...base, type: 'sabnzbd' }]), ['removeFromClient', 'changeCategory', 'ignore']);
});

test('pending states need queue ids, case does not matter', () => {
  for (const s of ['delay', 'downloadClientUnavailable', 'fallback', 'Delay', 'DOWNLOADCLIENTUNAVAILABLE']) assert.equal(isPending({ ...base, status: s, queueIds: [1] }), true, s);
  assert.equal(isPending({ ...base, status: 'downloading', queueIds: [1] }), false);
  assert.equal(isPending({ ...base, status: 'delay' }), false);
});

test('grab calls go per instance, bulk for several', () => {
  assert.deepEqual(grabCalls([{ ...base, status: 'delay', queueIds: [7] }]), [{ method: 'POST', path: `${q}/grab/7` }]);
  assert.deepEqual(
    grabCalls([
      { ...base, status: 'delay', queueIds: [7, 8] },
      { ...base, key: 'x', status: 'downloading', queueIds: [9] },
      { ...base, key: 'y', status: 'fallback', queueIds: [10] },
      { ...base, key: 'z', instance: 'radarr', type: 'radarr', status: 'delay', queueIds: [2] },
    ]),
    [
      { method: 'POST', path: `${q}/grab/bulk`, body: { ids: [7, 8, 10] } },
      { method: 'POST', path: '/api/i/radarr/api/v3/queue/grab/2' },
    ],
  );
  assert.deepEqual(grabCalls([{ ...base, status: 'downloading', queueIds: [1] }]), []);
});

test('unknown items and their filter', () => {
  const unknown = { ...base, queueIds: [1] };
  const series = { ...base, key: 'a', queueIds: [2], seriesId: 3 };
  const movie = { ...base, key: 'b', queueIds: [3], movieId: 4 };
  const sab = { ...base, key: 'c', type: 'sabnzbd' as const };
  assert.equal(isUnknown(unknown), true);
  assert.equal(isUnknown(series), false);
  assert.equal(isUnknown(movie), false);
  assert.equal(isUnknown(sab), false);
  assert.deepEqual(visibleItems([unknown, series, movie, sab], false), [series, movie, sab]);
  assert.deepEqual(visibleItems([unknown, series], true), [unknown, series]);
});

test('field list, defaults and storage', () => {
  assert.deepEqual(queueFields.map((f) => f.key), ['episodeTitle', 'languages', 'quality', 'formats', 'score', 'protocol', 'indexer', 'client', 'release', 'size', 'status', 'timeLeft', 'category', 'outputPath', 'added']);
  assert.deepEqual(queueFields.map((f) => f.label), ['Episode Title', 'Languages', 'Quality', 'Custom Formats', 'Score', 'Protocol', 'Indexer', 'Download Client', 'Release Title', 'Size', 'Status', 'Time Left', 'Category', 'Output Path', 'Added']);
  assert.deepEqual(defaultQueueFields(), ['episodeTitle', 'languages', 'quality', 'size', 'status', 'timeLeft', 'category']);
  assert.equal(queueFieldsKey, 'arrhub.queue.fields');
  assert.equal(queueUnknownKey, 'arrhub.queue.unknown');
});

test('stored fields are filtered, deduplicated and ordered like queueFields', () => {
  assert.deepEqual(storedQueueFields(JSON.stringify(['added', 'bogus', 'quality', 'added', 'episodeTitle'])), ['episodeTitle', 'quality', 'added']);
  for (const raw of [null, '{oops', '{"a":1}', '"quality"', '5']) assert.deepEqual(storedQueueFields(raw), defaultQueueFields(), String(raw));
});

test('stored unknown flag defaults to true', () => {
  assert.equal(storedShowUnknown(null), true);
  assert.equal(storedShowUnknown('true'), true);
  assert.equal(storedShowUnknown('x'), true);
  assert.equal(storedShowUnknown('false'), false);
});

test('field texts', () => {
  const it: QueueItem = {
    ...base, queueIds: [1], release: 'Rel', quality: 'WEBDL-720p', size: 3 << 20, left: 1 << 20, timeLeft: 90,
    status: 'downloading', sab: { instance: 's', nzoId: 'n', category: 'tv', priority: 'Normal', status: 'Paused' },
    episodeTitles: ['A', 'B'], languages: ['English', 'German'], formats: ['x265', 'HDR'], score: 15,
    protocol: 'usenet', indexer: 'Idx', client: 'SAB', outputPath: '/dl/x', added: '2026-11-21T13:50:23Z',
  };
  assert.equal(fieldText(it, 'episodeTitle'), 'A, B');
  assert.equal(fieldText(it, 'languages'), 'English, German');
  assert.equal(fieldText(it, 'formats'), 'x265, HDR');
  assert.equal(fieldText(it, 'quality'), 'WEBDL-720p');
  assert.equal(fieldText(it, 'score'), '+15');
  assert.equal(fieldText({ ...it, score: 0 }, 'score'), '0');
  assert.equal(fieldText({ ...it, score: -5 }, 'score'), '-5');
  assert.equal(fieldText({ ...it, queueIds: undefined }, 'score'), '');
  assert.equal(fieldText(it, 'protocol'), 'usenet');
  assert.equal(fieldText(it, 'indexer'), 'Idx');
  assert.equal(fieldText(it, 'client'), 'SAB');
  assert.equal(fieldText(it, 'outputPath'), '/dl/x');
  assert.equal(fieldText(it, 'release'), 'Rel');
  assert.equal(fieldText(it, 'size'), `${sizeText(2 << 20)} of ${sizeText(3 << 20)}`);
  assert.equal(fieldText(it, 'status'), 'Paused');
  assert.equal(fieldText({ ...it, sab: undefined }, 'status'), 'Downloading');
  assert.equal(fieldText(it, 'timeLeft'), duration(90));
  assert.equal(fieldText({ ...it, timeLeft: 0 }, 'timeLeft'), '');
  assert.equal(fieldText(it, 'category'), 'tv');
  assert.equal(fieldText(it, 'added'), dateText('2026-11-21T13:50:23Z'));
});

test('field texts of an empty item are empty strings', () => {
  const e: QueueItem = { ...base };
  for (const k of ['episodeTitle', 'languages', 'quality', 'formats', 'score', 'protocol', 'indexer', 'client', 'release', 'timeLeft', 'category', 'outputPath', 'added']) assert.equal(fieldText(e, k), '', k);
});
