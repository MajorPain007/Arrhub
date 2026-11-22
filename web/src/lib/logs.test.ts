import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterRows, logKind, pickInstance, sabLogPath, sabRows } from './logs.ts';

test('the arr apps have logs of their own, SABnzbd uses warnings, others have none', () => {
  for (const t of ['sonarr', 'radarr', 'prowlarr']) assert.equal(logKind(t), 'arr', t);
  assert.equal(logKind('sabnzbd'), 'sab');
  for (const t of ['seerr', 'unknown', '', 'Sonarr']) assert.equal(logKind(t), 'none', t);
});

test('pickInstance keeps the stored id when it exists, else the first one, else empty', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(pickInstance(list, 'b'), 'b');
  assert.equal(pickInstance(list, 'zzz'), 'a');
  assert.equal(pickInstance(list, null), 'a');
  assert.equal(pickInstance(list, ''), 'a');
  assert.equal(pickInstance([], 'b'), '');
  assert.equal(pickInstance([], null), '');
});

const rows = [
  { message: 'Download failed (timeout)', logger: 'DownloadService' },
  { message: 'Indexer OK', logger: 'Prowlarr.Indexers' },
  { message: 'Started', logger: 'Host' },
];

test('filterRows matches message or logger, ignoring case and surrounding spaces', () => {
  assert.deepEqual(filterRows(rows, 'TIMEOUT'), [rows[0]]);
  assert.deepEqual(filterRows(rows, '  downloadservice  '), [rows[0]]);
  assert.deepEqual(filterRows(rows, 'indexer'), [rows[1]]);
  assert.deepEqual(filterRows(rows, 'nothing'), []);
});

test('filterRows returns every row in order for an empty or blank term', () => {
  for (const term of ['', ' ', '   \t ']) assert.deepEqual(filterRows(rows, term), rows, JSON.stringify(term));
});

test('filterRows treats special characters literally, not as a regex', () => {
  assert.deepEqual(filterRows(rows, '('), [rows[0]]);
  assert.deepEqual(filterRows(rows, '(timeout)'), [rows[0]]);
  assert.deepEqual(filterRows(rows, 'Prowlarr.Indexers'), [rows[1]]);
  assert.deepEqual(filterRows(rows, 'Prowlarr.Indexer.'), []);
  assert.deepEqual(filterRows(rows, '.*'), []);
  assert.deepEqual(filterRows(rows, '['), []);
});

test('the SABnzbd log path asks for warnings only, never the showlog', () => {
  assert.equal(sabLogPath('sab1'), '/api/i/sab1/api?mode=warnings&output=json');
  assert.equal(sabLogPath('sab1').includes('showlog'), false);
});

test('sabRows converts warnings to rows, newest first', () => {
  const body = {
    warnings: [
      { type: 'WARNING', text: 'old', time: 1000, origin: 'a.py1' },
      { type: 'ERROR', text: 'new', time: 1795337019, origin: 'misc.py119' },
      { type: 'INFO', text: 'mid', time: 2000, origin: 'b.py2' },
    ],
  };
  assert.deepEqual(sabRows(body), [
    { time: new Date(1795337019 * 1000).toISOString(), level: 'error', origin: 'misc.py119', message: 'new' },
    { time: '1970-01-01T00:33:20.000Z', level: 'info', origin: 'b.py2', message: 'mid' },
    { time: '1970-01-01T00:16:40.000Z', level: 'warn', origin: 'a.py1', message: 'old' },
  ]);
});

test('sabRows keeps the input order for entries with the same time', () => {
  const body = {
    warnings: [
      { type: 'WARNING', text: 'first', time: 5, origin: 'x' },
      { type: 'WARNING', text: 'second', time: 5, origin: 'x' },
      { type: 'WARNING', text: 'third', time: 5, origin: 'x' },
    ],
  };
  assert.deepEqual(sabRows(body).map((r) => r.message), ['first', 'second', 'third']);
});

test('sabRows leaves out entries without text or without a numeric time', () => {
  const body = {
    warnings: [
      { type: 'WARNING', text: '', time: 1, origin: 'x' },
      { type: 'WARNING', text: 7, time: 1, origin: 'x' },
      { type: 'WARNING', time: 1, origin: 'x' },
      { type: 'WARNING', text: 'no time', origin: 'x' },
      { type: 'WARNING', text: 'string time', time: '1', origin: 'x' },
      { type: 'WARNING', text: 'kept', time: 1, origin: 'x' },
    ],
  };
  assert.deepEqual(sabRows(body).map((r) => r.message), ['kept']);
});

test('sabRows gives an empty list for anything that is not a warnings object', () => {
  for (const body of [null, undefined, 'x', 5, [], {}, { warnings: 'x' }, { warnings: {} }, { warnings: null }]) {
    assert.deepEqual(sabRows(body), [], JSON.stringify(body));
  }
});
