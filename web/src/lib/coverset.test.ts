import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverSet } from './detail.ts';
import { read } from '../testkit.ts';

test('coverSet lists the sizes the app keeps with their real widths', () => {
  assert.equal(coverSet('s', 4, 'poster', 'lastWrite=1'), '/api/i/s/MediaCover/4/poster-250.jpg?lastWrite=1 170w, /api/i/s/MediaCover/4/poster-500.jpg?lastWrite=1 340w, /api/i/s/MediaCover/4/poster.jpg?lastWrite=1 680w');
  assert.equal(coverSet('s', 4, 'fanart'), '/api/i/s/MediaCover/4/fanart-180.jpg 320w, /api/i/s/MediaCover/4/fanart-360.jpg 640w, /api/i/s/MediaCover/4/fanart.jpg 1920w');
  assert.equal(coverSet('a b', 4, 'banner'), '/api/i/a%20b/MediaCover/4/banner-35.jpg 190w, /api/i/a%20b/MediaCover/4/banner-70.jpg 379w, /api/i/a%20b/MediaCover/4/banner.jpg 758w');
});

test('Poster and Backdrop hand srcset, sizes and the narrow source to the image', () => {
  const poster = read('./components/Poster.svelte');
  assert.match(poster, /<img \{src\} \{srcset\} \{sizes\}/);
  const backdrop = read('./components/Backdrop.svelte');
  assert.match(backdrop, /<source media="\(max-width: 768px\)" srcset=\{narrow\} \/>/);
});

test('the poster shelves let the browser pick the size by the column width', () => {
  for (const n of ['Activity', 'Dashboard']) {
    const s = read(`./pages/${n}.svelte`);
    const lifts = s.match(/<Poster lift src=[^\n]*\/>/g) ?? [];
    assert.ok(lifts.length > 0, n);
    for (const t of lifts) {
      assert.match(t, /srcset=\{coverSet\(a\.instance, a\.id, 'poster', a\.posterVersion\)\}/, n);
      assert.match(t, /sizes="\(max-width: 768px\) 30vw, (min\(15vw, 220px\)|15vw)"/, n);
    }
    assert.match(s, /<Backdrop src=\{added\[0\] \? heroUrl\(added\[0\]\.instance, added\[0\]\.id, added\[0\]\.fanartVersion\) : ''\} narrow=\{added\[0\] \? fanartUrl\(added\[0\]\.instance, added\[0\]\.id, added\[0\]\.fanartVersion\) : ''\}>/, n);
  }
  assert.match(read('./pages/Detail.svelte'), /<Backdrop src=\{heroUrl\(instance\.id, id, versions\.fanart\)\} narrow=\{fanartUrl\(instance\.id, id, versions\.fanart\)\}/);
});

test('the library sizes its artwork by the settled tile instead of swapping every src', () => {
  const s = read('./pages/Library.svelte');
  assert.doesNotMatch(s, /\bhires\b/);
  assert.match(s, /settled = Number\(value\)/);
  const sets = s.match(/srcset=\{[^}]*\}[^/]*?sizes="[^"]*"/g) ?? [];
  assert.deepEqual(sets.map((t) => t.match(/sizes="([^"]*)"/)![1]), ['{settled}px', '{settled * 2}px', '{settled * 6}px', '{settled}px']);
  assert.equal(sets.filter((t) => t.includes("coverSet(instance.id, i.id, 'poster', i.versions.poster)")).length, 2);
  assert.match(sets[1], /coverSet\(instance\.id, i\.id, 'fanart', i\.versions\.fanart\)/);
  assert.match(sets[2], /i\.banner \? coverSet\(instance\.id, i\.id, 'banner', i\.versions\.banner\) : coverSet\(instance\.id, i\.id, 'fanart', i\.versions\.fanart\)/);
  assert.match(s, /contain-intrinsic-size: auto 170px;/);
});
