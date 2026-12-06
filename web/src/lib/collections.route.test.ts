import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageOf, type AppPage } from './apps.ts';
import { appMenu } from './menu.ts';
import { hrefFor, parseHash } from './router.ts';

test('the Collections and Discover routes are recognised', () => {
  for (const sub of ['collections', 'discover']) {
    assert.deepEqual(parseHash(`#/app/radarr/library/${sub}`), { page: 'app', id: 'radarr', area: 'library', sub });
    assert.equal(hrefFor({ page: 'app', id: 'radarr', area: 'library', sub }), `#/app/radarr/library/${sub}`);
  }
});

test('Collections and Discover take no query and no further segment', () => {
  for (const sub of ['collections', 'discover']) {
    assert.deepEqual(parseHash(`#/app/radarr/library/${sub}?q=x`), { page: 'notfound' });
    assert.deepEqual(parseHash(`#/app/radarr/library/${sub}/x`), { page: 'notfound' });
  }
});

test('the Movies menu lists the five pages in order', () => {
  const children = appMenu('radarr').find((m) => m.label === 'Movies')?.children ?? [];
  assert.deepEqual(children.map((c) => c.label), ['Library', 'Add New', 'Library Import', 'Collections', 'Discover']);
  assert.deepEqual(children[3], { label: 'Collections', area: 'library', sub: 'collections' });
  assert.deepEqual(children[4], { label: 'Discover', area: 'library', sub: 'discover' });
});

test('the Series menu keeps exactly its three pages', () => {
  const children = appMenu('sonarr').find((m) => m.label === 'Series')?.children ?? [];
  assert.deepEqual(children.map((c) => c.label), ['Library', 'Add New', 'Library Import']);
});

test('radarr opens its own pages, sonarr falls back to the library', () => {
  const route = (sub: string) => ({ page: 'app' as const, id: 'x', area: 'library' as const, sub });
  assert.equal(pageOf('radarr', route('collections')), 'collections');
  assert.equal(pageOf('radarr', route('discover')), 'discover');
  assert.equal(pageOf('sonarr', route('collections')), 'library');
  assert.equal(pageOf('sonarr', route('discover')), 'library');
  const pages: AppPage[] = ['collections', 'discover'];
  assert.deepEqual(pages, ['collections', 'discover']);
});
