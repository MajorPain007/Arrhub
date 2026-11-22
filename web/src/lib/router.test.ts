import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hrefFor, parseHash, type Route } from './router.ts';

test('empty hash opens Activity', () => {
  for (const h of ['', '#', '#/']) assert.deepEqual(parseHash(h), { page: 'activity' });
});

test('fixed sections are recognised', () => {
  for (const page of ['activity', 'calendar', 'instances', 'settings', 'diagnostics', 'api', 'logs'] as const) {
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
  const routes: Route[] = [{ page: 'activity' }, { page: 'calendar' }, { page: 'instances' }, { page: 'settings' }, { page: 'diagnostics' }, { page: 'api' }, { page: 'logs' }, { page: 'instance', id: 'radarr_2' }, { page: 'instance', id: 'radarr_2', view: 'wanted' }, { page: 'instance', id: 'radarr_2', view: 'add' }, { page: 'instance', id: 'radarr_2', view: 'import' }, { page: 'instance', id: 'radarr_2', item: 7 }];
  for (const r of routes) assert.deepEqual(parseHash(hrefFor(r)), r);
  assert.equal(hrefFor({ page: 'instance', id: 'sab' }), '#/instance/sab');
  assert.equal(hrefFor({ page: 'instance', id: 'sonarr', view: 'import' }), '#/instance/sonarr/import');
});

test('add route carries the search term from ?q=', () => {
  assert.deepEqual(parseHash('#/instance/sonarr/add?q=Foo%20Bar'), { page: 'instance', id: 'sonarr', view: 'add', term: 'Foo Bar' });
  assert.deepEqual(parseHash('#/instance/radarr/add?q=%C3%84rzte'), { page: 'instance', id: 'radarr', view: 'add', term: 'Ärzte' });
});

test('add route without a term has no term property', () => {
  for (const h of ['#/instance/sonarr/add', '#/instance/sonarr/add?q=']) {
    const r = parseHash(h);
    assert.deepEqual(r, { page: 'instance', id: 'sonarr', view: 'add' }, h);
    assert.equal('term' in r, false, h);
  }
});

test('?q= on other pages gives notfound', () => {
  for (const h of ['#/instance/sonarr/wanted?q=x', '#/instance/sonarr?q=x', '#/instance/sonarr/7?q=x', '#/instance/sonarr/import?q=x', '#/activity?q=x']) {
    assert.deepEqual(parseHash(h), { page: 'notfound' }, h);
  }
});

test('hrefFor encodes the add term and round-trips', () => {
  assert.equal(hrefFor({ page: 'instance', id: 'sonarr', view: 'add', term: 'Foo Bar' }), '#/instance/sonarr/add?q=Foo%20Bar');
  for (const term of ['Foo Bar', 'a&b=c', 'x#y', 'Ärzte?', '50%']) {
    const r: Route = { page: 'instance', id: 'radarr', view: 'add', term };
    assert.deepEqual(parseHash(hrefFor(r)), r, term);
  }
  assert.equal(hrefFor({ page: 'instance', id: 'sonarr', view: 'add' }), '#/instance/sonarr/add');
});

test('the settings of an instance open on a section, unknown sections do not exist', () => {
  assert.deepEqual(parseHash('#/instance/sonarr/settings'), { page: 'instance', id: 'sonarr', view: 'settings' });
  assert.deepEqual(parseHash('#/instance/sonarr/settings/downloadclient'), { page: 'instance', id: 'sonarr', view: 'settings', area: 'downloadclient' });
  assert.deepEqual(parseHash('#/instance/sonarr/settings/nope'), { page: 'notfound' });
  assert.deepEqual(parseHash('#/instance/sonarr/wanted/indexer'), { page: 'notfound' });
  assert.equal(hrefFor({ page: 'instance', id: 'sonarr', view: 'settings', area: 'notification' }), '#/instance/sonarr/settings/notification');
});

test('every settings section of the apps has a route', () => {
  for (const key of ['qualityprofile', 'customformat', 'naming', 'host', 'ui', 'tag', 'exclusions']) {
    assert.deepEqual(parseHash(`#/instance/radarr/settings/${key}`), { page: 'instance', id: 'radarr', view: 'settings', area: key });
  }
});

test('the logs page has a plain route and takes no path or query', () => {
  assert.deepEqual(parseHash('#/logs'), { page: 'logs' });
  assert.equal(hrefFor({ page: 'logs' }), '#/logs');
  for (const h of ['#/logs/x', '#/logs?x=1']) assert.deepEqual(parseHash(h), { page: 'notfound' }, h);
});
