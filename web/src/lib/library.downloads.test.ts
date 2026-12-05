import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as lib from './library.ts';

type Row = { instance: string; seriesId?: number; movieId?: number; episodes?: string[]; status: string };
const run = (rows: Row[], instance: string) => (lib.libraryDownloads as (r: Row[], i: string) => Map<number, { queued: number; status: string }>)(rows, instance);

test('no rows give an empty map', () => {
  assert.equal(run([], 'sonarr').size, 0);
});

test('Sonarr counts distinct episode codes per series', () => {
  const m = run([
    { instance: 'sonarr', seriesId: 1, episodes: ['S01E01', 'S01E02'], status: 'downloading' },
    { instance: 'sonarr', seriesId: 1, episodes: ['S01E02', 'S01E03'], status: 'queued' },
    { instance: 'sonarr', seriesId: 2, episodes: ['S02E01'], status: 'queued' },
  ], 'sonarr');
  assert.equal(m.get(1)?.queued, 3);
  assert.equal(m.get(2)?.queued, 1);
  assert.equal(m.size, 2);
});

test('a row without codes counts as one', () => {
  const m = run([{ instance: 'sonarr', seriesId: 1, status: 'queued' }, { instance: 'sonarr', seriesId: 2, episodes: [], status: 'queued' }], 'sonarr');
  assert.equal(m.get(1)?.queued, 1);
  assert.equal(m.get(2)?.queued, 1);
});

test('status is lowercase of the first downloading row, else the first', () => {
  const m = run([
    { instance: 's', seriesId: 1, episodes: ['a'], status: 'Queued' },
    { instance: 's', seriesId: 1, episodes: ['b'], status: 'Downloading' },
    { instance: 's', seriesId: 1, episodes: ['c'], status: 'Downloading' },
    { instance: 's', seriesId: 2, episodes: ['a'], status: 'Paused' },
    { instance: 's', seriesId: 2, episodes: ['b'], status: 'Queued' },
  ], 's');
  assert.equal(m.get(1)?.status, 'downloading');
  assert.equal(m.get(2)?.status, 'paused');
});

test('Radarr rows count as one movie each', () => {
  const m = run([{ instance: 'r', movieId: 7, status: 'Downloading' }, { instance: 'r', movieId: 8, status: 'Queued' }, { instance: 'r', movieId: 7, status: 'Queued' }], 'r');
  assert.deepEqual(m.get(7), { queued: 1, status: 'downloading' });
  assert.deepEqual(m.get(8), { queued: 1, status: 'queued' });
});

test('other instances and rows without ids are ignored', () => {
  const m = run([
    { instance: 'other', seriesId: 1, episodes: ['a'], status: 'queued' },
    { instance: 'sab', status: 'downloading' },
    { instance: 'sonarr', status: 'downloading' },
    { instance: 'sonarr', seriesId: 3, episodes: ['a'], status: 'queued' },
  ], 'sonarr');
  assert.deepEqual([...m.keys()], [3]);
});

test('the input rows stay unchanged', () => {
  const rows: Row[] = [{ instance: 's', seriesId: 1, episodes: ['a'], status: 'Queued' }];
  const copy = JSON.parse(JSON.stringify(rows));
  run(rows, 's');
  assert.deepEqual(rows, copy);
});
