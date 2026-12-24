import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('ScoreCell exists with score and formats props', () => {
  assert.ok(existsSync(new URL('../components/ScoreCell.svelte', import.meta.url)), 'components/ScoreCell.svelte is missing');
  const src = read('components/ScoreCell.svelte');
  assert.match(src, /\bscore\b/);
  assert.match(src, /\bformats\b/);
  assert.match(src, /\$props\(\)/);
});

for (const file of ['components/SearchDialog.svelte', 'components/FilesDialog.svelte', 'components/EpisodeDialog.svelte', 'pages/Detail.svelte']) {
  test(`${file} uses ScoreCell`, () => {
    assert.match(read(file), /<ScoreCell\b/);
  });
}

test('SearchDialog no longer has its own tooltip', () => {
  const src = read('components/SearchDialog.svelte');
  assert.doesNotMatch(src, /\bshowTip\b/);
  assert.doesNotMatch(src, /\.tip\b/);
  assert.doesNotMatch(src, /class="tip"/);
});

test('FilesDialog has a sortable Score column and a scores prop', () => {
  const src = read('components/FilesDialog.svelte');
  assert.match(src, /Score/);
  assert.match(src, /aria-sort/);
  assert.match(src, /sortByScore/);
  assert.match(src, /\bscores\b/);
});

test('EpisodeDialog has a scores prop', () => {
  assert.match(read('components/EpisodeDialog.svelte'), /\bscores\b/);
});

test('Detail passes scores to FilesDialog and EpisodeDialog', () => {
  const src = read('pages/Detail.svelte');
  for (const tag of ['FilesDialog', 'EpisodeDialog']) {
    const m = src.match(new RegExp(`<${tag}\\b[\\s\\S]*?/>`));
    assert.ok(m, `<${tag} not found in Detail.svelte`);
    assert.match(m[0], /\bscores\b/, `<${tag} gets no scores`);
  }
});

test('ScoreCell closes its tip with Escape and on a second tap, hover only for a mouse', () => {
  const src = read('components/ScoreCell.svelte');
  assert.match(src, /if \(e\.key !== 'Escape' \|\| !tip\) return;\s+e\.preventDefault\(\);\s+tip = null;/);
  assert.match(src, /onclick=\{\(e\) => \(tip && !hovered \? \(tip = null\) : show\(e\.currentTarget\)\)\}/);
  assert.match(src, /onpointerenter=\{\(e\) => e\.pointerType === 'mouse'/);
  assert.doesNotMatch(src, /onmouseenter/);
});
