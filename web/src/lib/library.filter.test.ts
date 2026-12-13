import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as lib from './library.ts';
import { statusBar } from './status.ts';
import { sizeText } from './format.ts';

const movies = lib.libraryItems('radarr', [
  { id: 1, title: 'Wanted', year: 2020, status: 'released', monitored: true, added: '', qualityProfileId: 1, tags: [], hasFile: false, isAvailable: true },
  { id: 2, title: 'NotYet', year: 2030, status: 'announced', monitored: true, added: '', qualityProfileId: 1, tags: [], hasFile: false, isAvailable: false },
  { id: 3, title: 'Skipped', year: 2020, status: 'released', monitored: false, added: '', qualityProfileId: 2, tags: [], hasFile: false, isAvailable: true },
  { id: 4, title: 'Unmet', year: 2020, status: 'released', monitored: true, added: '', qualityProfileId: 2, tags: [], hasFile: true, sizeOnDisk: 10, movieFile: { qualityCutoffNotMet: true } },
  { id: 5, title: 'Done', year: 2020, status: 'released', monitored: false, added: '', qualityProfileId: 1, tags: [], hasFile: true, sizeOnDisk: 10, movieFile: { qualityCutoffNotMet: false } },
] as never);
const ids = (l: { id: number }[]) => l.map((i) => i.id);
const f = (o: Partial<lib.Filter>): lib.Filter => ({ ...lib.noFilter, ...o });

test('noFilter has an empty extra', () => {
  assert.equal(lib.noFilter.extra, '');
  assert.deepEqual(ids(lib.filterItems(movies, lib.noFilter)), [1, 2, 3, 4, 5]);
});

test('wanted means monitored, without file and available', () => {
  assert.deepEqual(ids(lib.filterItems(movies, f({ extra: 'wanted' }))), [1]);
});

test('cutoff means a file that does not meet the cutoff', () => {
  assert.deepEqual(ids(lib.filterItems(movies, f({ extra: 'cutoff' }))), [4]);
});

test('downloaded means a file exists', () => {
  assert.deepEqual(ids(lib.filterItems(movies, f({ extra: 'downloaded' }))), [4, 5]);
});

test('extra combines with the other fields', () => {
  assert.deepEqual(ids(lib.filterItems(movies, f({ extra: 'downloaded', monitored: 'no' }))), [5]);
  assert.deepEqual(ids(lib.filterItems(movies, f({ extra: 'downloaded', profile: 2 }))), [4]);
  assert.deepEqual(ids(lib.filterItems(movies, f({ extra: 'wanted', query: 'zzz' }))), []);
  assert.deepEqual(ids(lib.filterItems(movies, f({ extra: 'wanted', monitored: 'no' }))), []);
});

test('filtering empty input is empty', () => {
  assert.deepEqual(lib.filterItems([], f({ extra: 'wanted' })), []);
});

const allBase = { monitored: 'all', missing: false, status: '', extra: '' };

test('Sonarr quick filters', () => {
  const q = lib.quickFilters('sonarr');
  assert.deepEqual(q.map((x) => x.key), ['all', 'monitored', 'unmonitored', 'continuing', 'ended', 'missing']);
  assert.deepEqual(q.map((x) => x.label), ['All', 'Monitored Only', 'Unmonitored Only', 'Continuing Only', 'Ended Only', 'Missing Episodes']);
  const by = (k: string) => q.find((x) => x.key === k)!.conditions;
  assert.deepEqual(by('all'), allBase);
  assert.deepEqual(by('monitored'), { ...allBase, monitored: 'yes' });
  assert.deepEqual(by('unmonitored'), { ...allBase, monitored: 'no' });
  assert.deepEqual(by('continuing'), { ...allBase, status: 'continuing' });
  assert.deepEqual(by('ended'), { ...allBase, status: 'ended' });
  assert.deepEqual(by('missing'), { ...allBase, missing: true });
});

test('Radarr quick filters', () => {
  const q = lib.quickFilters('radarr');
  assert.deepEqual(q.map((x) => x.key), ['all', 'monitored', 'unmonitored', 'missing', 'wanted', 'cutoff', 'downloaded']);
  assert.deepEqual(q.map((x) => x.label), ['All', 'Monitored Only', 'Unmonitored Only', 'Missing', 'Wanted', 'Cutoff Unmet', 'Downloaded']);
  const by = (k: string) => q.find((x) => x.key === k)!.conditions;
  assert.deepEqual(by('missing'), { ...allBase, missing: true });
  assert.deepEqual(by('wanted'), { ...allBase, extra: 'wanted' });
  assert.deepEqual(by('cutoff'), { ...allBase, extra: 'cutoff' });
  assert.deepEqual(by('downloaded'), { ...allBase, extra: 'downloaded' });
});

test('every quick filter names all four keys', () => {
  for (const type of ['sonarr', 'radarr'] as const) {
    for (const x of lib.quickFilters(type)) {
      for (const k of ['monitored', 'missing', 'status', 'extra']) assert.ok(k in x.conditions, `${type}.${x.key}.${k}`);
    }
  }
});

test('a quick filter overrides the earlier conditions', () => {
  const current = f({ extra: 'wanted', missing: true, status: 'ended', monitored: 'no', query: 'abc' });
  const all = lib.quickFilters('radarr').find((x) => x.key === 'all')!.conditions;
  const next = { ...current, ...all };
  assert.equal(next.extra, '');
  assert.equal(next.missing, false);
  assert.equal(next.status, '');
  assert.equal(next.monitored, 'all');
  assert.equal(next.query, 'abc');
});

const shows = lib.libraryItems('sonarr', [
  { id: 1, title: 'A', year: 0, status: 'ended', monitored: true, added: '', qualityProfileId: 1, tags: [], statistics: { sizeOnDisk: 1024, episodeCount: 10, episodeFileCount: 4 } },
  { id: 2, title: 'B', year: 0, status: 'continuing', monitored: true, added: '', qualityProfileId: 1, tags: [], statistics: { episodeCount: 20, episodeFileCount: 0 } },
  { id: 3, title: 'C', year: 0, status: 'continuing', monitored: false, added: '', qualityProfileId: 1, tags: [], statistics: { episodeCount: 5, episodeFileCount: 0 } },
  { id: 4, title: 'D', year: 0, status: 'continuing', monitored: true, added: '', qualityProfileId: 1, tags: [] },
] as never);

test('libraryStats counts status and monitoring', () => {
  const s = lib.libraryStats(shows);
  assert.equal(s.titles, 4);
  assert.equal(s.ended, 1);
  assert.equal(s.continuing, 3);
  assert.equal(s.monitored, 3);
  assert.equal(s.unmonitored, 1);
  assert.equal(s.episodes, 35);
  assert.equal(s.files, 4);
  const e = lib.libraryStats([]);
  assert.deepEqual([e.titles, e.ended, e.continuing, e.monitored, e.unmonitored], [0, 0, 0, 0, 0]);
});

test('statsText for Sonarr', () => {
  const s = lib.libraryStats(shows);
  assert.equal(lib.statsText('sonarr', s), `4 series · 1 ended · 3 continuing · 3 monitored · 1 unmonitored · 35 episodes · 4 files · ${sizeText(1024)}`);
  assert.equal(lib.statsText('sonarr', lib.libraryStats([])), '0 series · 0 ended · 0 continuing · 0 monitored · 0 unmonitored · 0 episodes · 0 files · 0 KB'.replace('0 KB', sizeText(0)));
});

test('statsText for Radarr', () => {
  const s = lib.libraryStats(movies);
  assert.equal(lib.statsText('radarr', s), `5 movies · 2 movie files · 3 monitored · 2 unmonitored · ${sizeText(20)}`);
  assert.equal(lib.statsText('radarr', lib.libraryStats(movies.slice(0, 1))), '1 movie · 0 movie files · 1 monitored · 0 unmonitored · 0 KB'.replace('0 KB', sizeText(0)));
});

test('statsText uses the singular', () => {
  const one = lib.libraryItems('sonarr', [{ id: 1, title: 'A', year: 0, status: 'ended', monitored: true, added: '', qualityProfileId: 1, tags: [], statistics: { episodeCount: 1, episodeFileCount: 1 } }] as never);
  assert.match(lib.statsText('sonarr', lib.libraryStats(one)), /^1 series · 1 ended · 0 continuing · 1 monitored · 0 unmonitored · 1 episode · 1 file · /);
  const mv = lib.libraryItems('radarr', [{ id: 1, title: 'A', year: 0, status: 'released', monitored: true, added: '', qualityProfileId: 1, tags: [], hasFile: true }] as never);
  assert.match(lib.statsText('radarr', lib.libraryStats(mv)), /^1 movie · 1 movie file · 1 monitored · 0 unmonitored · /);
});

test('legend for Sonarr', () => {
  assert.deepEqual(lib.legendOf('sonarr'), [
    { kind: 'running', label: 'Continuing (All episodes downloaded)' },
    { kind: 'complete', label: 'Ended (All episodes downloaded)' },
    { kind: 'missing', label: 'Missing Episodes (Series monitored)' },
    { kind: 'unmonitored', label: 'Missing Episodes (Series not monitored)' },
    { kind: 'downloading', label: 'Downloading (One or more episodes)' },
  ]);
});

test('legend for Radarr', () => {
  assert.deepEqual(lib.legendOf('radarr'), [
    { kind: 'complete', label: 'Downloaded (Monitored)' },
    { kind: 'unmonitoredDone', label: 'Downloaded (Unmonitored)' },
    { kind: 'missing', label: 'Missing (Monitored)' },
    { kind: 'unmonitored', label: 'Missing (Unmonitored)' },
    { kind: 'downloading', label: 'Queued' },
    { kind: 'unreleased', label: 'Unreleased' },
  ]);
});

test('statusBar shows downloading when asked', () => {
  const s = shows[0];
  assert.deepEqual(statusBar('sonarr', s, true), { kind: 'downloading', pct: 40 });
  assert.deepEqual(statusBar('sonarr', s, false), { kind: 'missing', pct: 40 });
  assert.deepEqual(statusBar('sonarr', s), { kind: 'missing', pct: 40 });
  assert.equal(statusBar('radarr', movies[0], true).kind, 'downloading');
  assert.equal(statusBar('radarr', movies[3], true).pct, 100);
  assert.equal(statusBar('radarr', movies[0]).kind, 'missing');
});
