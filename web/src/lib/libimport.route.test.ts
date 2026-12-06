import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageOf, type AppPage } from './apps.ts';
import { appMenu } from './menu.ts';
import { hrefFor, parseHash } from './router.ts';

test('the Library Import route is recognised for both apps', () => {
  assert.deepEqual(parseHash('#/app/sonarr/library/import'), { page: 'app', id: 'sonarr', area: 'library', sub: 'import' });
  assert.deepEqual(parseHash('#/app/radarr/library/import'), { page: 'app', id: 'radarr', area: 'library', sub: 'import' });
  assert.equal(hrefFor({ page: 'app', id: 'radarr', area: 'library', sub: 'import' }), '#/app/radarr/library/import');
});

test('Library Import takes no query and no further segment', () => {
  assert.deepEqual(parseHash('#/app/sonarr/library/import?q=x'), { page: 'notfound' });
  assert.deepEqual(parseHash('#/app/sonarr/library/import/x'), { page: 'notfound' });
});

test('the menu offers Library Import after Add New', () => {
  for (const [type, group] of [['sonarr', 'Series'], ['radarr', 'Movies']]) {
    const children = appMenu(type).find((m) => m.label === group)?.children ?? [];
    assert.deepEqual(children.map((c) => c.label).slice(0, 3), ['Library', 'Add New', 'Library Import'], type);
    assert.deepEqual(children[2], { label: 'Library Import', area: 'library', sub: 'import' });
  }
});

test('Library Import opens its own page and Manual Import is unchanged', () => {
  for (const type of ['sonarr', 'radarr']) {
    assert.equal(pageOf(type, { page: 'app', id: 's', area: 'library', sub: 'import' }), 'libimport');
    assert.equal(pageOf(type, { page: 'app', id: 's', area: 'activity', sub: 'import' }), 'import');
  }
  const p: AppPage = 'libimport';
  assert.equal(p, 'libimport');
});
