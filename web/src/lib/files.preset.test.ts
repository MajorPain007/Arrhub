import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presetOf, qualityText, type FileRecord } from './files.ts';
import { useLang } from './i18n.ts';

useLang('en');

const file = (id: number, languages: number[], quality: number, version = 1, real = 0): FileRecord => ({
  id, relativePath: `${id}.mkv`, path: `/${id}.mkv`, size: 1, languages: languages.map((l) => ({ id: l, name: String(l) })), quality: { quality: { id: quality, name: 'WEB-DL' }, revision: { version, real, isRepack: false } },
});

test('the edit dialog starts with what all chosen files share', () => {
  assert.deepEqual(presetOf([file(1, [4], 3, 2)]), { languages: [4], quality: '3', proper: true, real: false });
  assert.deepEqual(presetOf([file(1, [4], 3, 2), file(2, [4, 1], 5, 1)]), { languages: [], quality: '', proper: false, real: false });
});

test('the quality column names Proper and Real', () => {
  assert.deepEqual([file(1, [], 3), file(2, [], 3, 2), file(3, [], 3, 2, 1)].map((f) => qualityText(f.quality)), ['WEB-DL', 'WEB-DL Proper', 'WEB-DL Proper Real']);
});
