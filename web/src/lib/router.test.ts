import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hrefFor, parseHash, type Route } from './router.ts';

test('empty hash opens Activity', () => {
  for (const h of ['', '#', '#/']) assert.deepEqual(parseHash(h), { page: 'activity' });
});

test('fixed sections are recognised', () => {
  for (const page of ['activity', 'calendar', 'instances', 'settings', 'diagnostics', 'api'] as const) {
    assert.deepEqual(parseHash('#/' + page), { page });
  }
});

test('instance routes carry the instance id', () => {
  assert.deepEqual(parseHash('#/instance/sonarr-4k'), { page: 'instance', id: 'sonarr-4k' });
});

test('instance sub pages are Wanted and the detail of one item', () => {
  assert.deepEqual(parseHash('#/instance/sonarr/wanted'), { page: 'instance', id: 'sonarr', view: 'wanted' });
  assert.deepEqual(parseHash('#/instance/sonarr/add'), { page: 'instance', id: 'sonarr', view: 'add' });
  assert.deepEqual(parseHash('#/instance/sonarr/import'), { page: 'instance', id: 'sonarr', view: 'import' });
  assert.deepEqual(parseHash('#/instance/sonarr/42'), { page: 'instance', id: 'sonarr', item: 42 });
  for (const h of ['#/instance/sonarr/0', '#/instance/sonarr/-1', '#/instance/sonarr/1.5', '#/instance/sonarr/wanted/1', '#/instance/sonarr/1/2', '#/instance/sonarr/Wanted', '#/instance/sonarr/import/5', '#/instance/sonarr/imports', '#/instance/sonarr/99999999999999']) {
    assert.deepEqual(parseHash(h), { page: 'notfound' }, h);
  }
});

test('unknown or malformed hashes give notfound', () => {
  for (const h of ['#/nope', '#/instance', '#/instance/', '#/instance/Bad', '#/instance/a/b/c', '#/activity/x', '#/instance/' + 'a'.repeat(33), '#activity', '#/instance/%2e%2e', '#/instance/a.b']) {
    assert.deepEqual(parseHash(h), { page: 'notfound' }, h);
  }
});

test('hrefFor and parseHash round-trip', () => {
  const routes: Route[] = [{ page: 'activity' }, { page: 'calendar' }, { page: 'instances' }, { page: 'settings' }, { page: 'diagnostics' }, { page: 'api' }, { page: 'instance', id: 'radarr_2' }, { page: 'instance', id: 'radarr_2', view: 'wanted' }, { page: 'instance', id: 'radarr_2', view: 'add' }, { page: 'instance', id: 'radarr_2', view: 'import' }, { page: 'instance', id: 'radarr_2', item: 7 }];
  for (const r of routes) assert.deepEqual(parseHash(hrefFor(r)), r);
  assert.equal(hrefFor({ page: 'instance', id: 'sab' }), '#/instance/sab');
  assert.equal(hrefFor({ page: 'instance', id: 'sonarr', view: 'import' }), '#/instance/sonarr/import');
});
