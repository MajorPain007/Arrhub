import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupSeasons, newestFirst, type Episode } from './detail.ts';
import { renameRows, type RenameRecord } from './files.ts';
import { read } from '../testkit.ts';

const at = (seasonNumber: number, episodeNumber: number) => ({ seasonNumber, episodeNumber });
const code = (e: { seasonNumber: number; episodeNumber: number }) => `${e.seasonNumber}x${e.episodeNumber}`;

test('newest first puts higher seasons on top, higher episodes on top within a season and Specials last', () => {
  const list = [at(0, 1), at(1, 2), at(10, 1), at(1, 10), at(2, 1), at(0, 2)];
  assert.deepEqual([...list].sort(newestFirst).map(code), ['10x1', '2x1', '1x10', '1x2', '0x2', '0x1']);
});

test('the episodes of a season are listed from the last to the first', () => {
  const ep = (id: number, seasonNumber: number, episodeNumber: number): Episode => ({ id, seasonNumber, episodeNumber, title: `E${id}`, monitored: true, hasFile: false, airDateUtc: '' }) as Episode;
  const groups = groupSeasons([{ seasonNumber: 1, monitored: true }, { seasonNumber: 0, monitored: true }, { seasonNumber: 2, monitored: true }], [ep(1, 1, 1), ep(2, 1, 2), ep(3, 1, 10), ep(4, 0, 1), ep(5, 2, 1)]);
  assert.deepEqual(groups.map((g) => g.number), [2, 1, 0]);
  assert.deepEqual(groups[1].episodes.map((e) => e.episodeNumber), [10, 2, 1]);
});

test('the rename preview lists the newest episode first', () => {
  const raw: RenameRecord[] = [
    { episodeFileId: 1, seasonNumber: 1, episodeNumbers: [1], existingPath: 'a', newPath: 'a2' },
    { episodeFileId: 2, seasonNumber: 1, episodeNumbers: [2, 3], existingPath: 'b', newPath: 'b2' },
    { episodeFileId: 3, seasonNumber: 0, episodeNumbers: [1], existingPath: 'c', newPath: 'c2' },
  ];
  assert.deepEqual(renameRows('sonarr', raw).map((r) => r.fileId), [2, 1, 3]);
});

test('Manage Episodes starts with the newest file like Sonarr, Radarr and an import with the first name', () => {
  assert.match(read('pages/ManualImport.svelte'), /key: 'name', up: untrack\(\(\) => item === undefined \|\| instance\.type !== 'sonarr'\)/);
});
