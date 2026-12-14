import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageOf } from './apps.ts';
import { detailHref, hrefFor, legacyTarget, parseHash, type Route } from './router.ts';

test('empty hash opens the Overview', () => {
  for (const h of ['', '#', '#/']) assert.deepEqual(parseHash(h), { page: 'overview' });
  assert.equal(hrefFor({ page: 'overview' }), '#/');
});

test('fixed sections are recognised', () => {
  for (const page of ['activity', 'calendar', 'instances', 'settings', 'diagnostics', 'api', 'logs'] as const) {
    assert.deepEqual(parseHash('#/' + page), { page });
  }
  assert.deepEqual(parseHash('#/activity/history'), { page: 'activity', sub: 'history' });
});

test('app routes carry instance, area, sub area and title', () => {
  assert.deepEqual(parseHash('#/app/sonarr-4k'), { page: 'app', id: 'sonarr-4k' });
  assert.deepEqual(parseHash('#/app/sonarr/library'), { page: 'app', id: 'sonarr', area: 'library' });
  assert.deepEqual(parseHash('#/app/sonarr/library/42'), { page: 'app', id: 'sonarr', area: 'library', item: 42 });
  assert.deepEqual(parseHash('#/app/sonarr/library/add'), { page: 'app', id: 'sonarr', area: 'library', sub: 'add' });
  assert.deepEqual(parseHash('#/app/sonarr/calendar'), { page: 'app', id: 'sonarr', area: 'calendar' });
  assert.deepEqual(parseHash('#/app/sonarr/activity/history'), { page: 'app', id: 'sonarr', area: 'activity', sub: 'history' });
  assert.deepEqual(parseHash('#/app/sonarr/activity/blocklist'), { page: 'app', id: 'sonarr', area: 'activity', sub: 'blocklist' });
  assert.deepEqual(parseHash('#/app/sonarr/activity/import'), { page: 'app', id: 'sonarr', area: 'activity', sub: 'import' });
  assert.deepEqual(parseHash('#/app/sonarr/wanted/cutoff'), { page: 'app', id: 'sonarr', area: 'wanted', sub: 'cutoff' });
  assert.deepEqual(parseHash('#/app/sonarr/settings/downloadclient'), { page: 'app', id: 'sonarr', area: 'settings', sub: 'downloadclient' });
  assert.deepEqual(parseHash('#/app/sonarr/system/tasks'), { page: 'app', id: 'sonarr', area: 'system', sub: 'tasks' });
});

test('unknown or malformed hashes give notfound', () => {
  for (const h of [
    '#/nope', '#activity', '#/activity/x', '#/activity/history/1', '#/calendar/history', '#/logs/x', '#/logs?x=1', '#/activity?q=x',
    '#/app', '#/app/', '#/app/Bad', '#/app/a.b', '#/app/%2e%2e', '#/app/' + 'a'.repeat(33),
    '#/app/sonarr/nope', '#/app/sonarr/Library', '#/app/sonarr/library/0', '#/app/sonarr/library/-1', '#/app/sonarr/library/1.5', '#/app/sonarr/library/99999999999999',
    '#/app/sonarr/library/1/2', '#/app/sonarr/library/add/1', '#/app/sonarr/wanted/missing', '#/app/sonarr/wanted/1', '#/app/sonarr/calendar/x',
    '#/app/sonarr/settings/nope', '#/app/sonarr/settings/blocklist', '#/app/sonarr/system/indexer', '#/app/sonarr/activity/queue', '#/app/sonarr/constructor', '#/app/sonarr/settings/constructor',
    '#/app/sonarr/a/b/c/d',
  ]) {
    assert.deepEqual(parseHash(h), { page: 'notfound' }, h);
  }
});

test('the add page carries the search term from ?q=, no other page takes a query', () => {
  assert.deepEqual(parseHash('#/app/sonarr/library/add?q=Foo%20Bar'), { page: 'app', id: 'sonarr', area: 'library', sub: 'add', term: 'Foo Bar' });
  assert.deepEqual(parseHash('#/app/radarr/library/add?q=%C3%84rzte'), { page: 'app', id: 'radarr', area: 'library', sub: 'add', term: 'Ärzte' });
  for (const h of ['#/app/sonarr/library/add', '#/app/sonarr/library/add?q=']) {
    const r = parseHash(h);
    assert.deepEqual(r, { page: 'app', id: 'sonarr', area: 'library', sub: 'add' }, h);
    assert.equal('term' in r, false, h);
  }
  for (const h of ['#/app/sonarr?q=x', '#/app/sonarr/library?q=x', '#/app/sonarr/library/7?q=x', '#/app/sonarr/wanted?q=x', '#/app/sonarr/activity/import?q=x']) {
    assert.deepEqual(parseHash(h), { page: 'notfound' }, h);
  }
});

test('hrefFor and parseHash round-trip', () => {
  const routes: Route[] = [
    { page: 'overview' }, { page: 'activity' }, { page: 'activity', sub: 'history' }, { page: 'calendar' }, { page: 'instances' }, { page: 'settings' }, { page: 'diagnostics' }, { page: 'api' }, { page: 'logs' },
    { page: 'app', id: 'radarr_2' }, { page: 'app', id: 'radarr_2', area: 'library' }, { page: 'app', id: 'radarr_2', area: 'library', item: 7 },
    { page: 'app', id: 'radarr_2', area: 'library', sub: 'add' }, { page: 'app', id: 'radarr_2', area: 'wanted', sub: 'cutoff' }, { page: 'app', id: 'radarr_2', area: 'settings', sub: 'naming' },
    { page: 'app', id: 'radarr_2', area: 'system', sub: 'backup' }, { page: 'app', id: 'radarr_2', area: 'activity', sub: 'history' },
  ];
  for (const r of routes) assert.deepEqual(parseHash(hrefFor(r)), r, hrefFor(r));
  assert.equal(hrefFor({ page: 'app', id: 'sab' }), '#/app/sab');
  assert.equal(hrefFor({ page: 'app', id: 'sonarr', area: 'activity', sub: undefined }), '#/app/sonarr/activity');
  for (const term of ['Foo Bar', 'a&b=c', 'x#y', 'Ärzte?', '50%']) {
    const r: Route = { page: 'app', id: 'radarr', area: 'library', sub: 'add', term };
    assert.deepEqual(parseHash(hrefFor(r)), r, term);
  }
});

test('old instance addresses lead to the matching new page', () => {
  const cases: [string, string][] = [
    ['#/instance/sonarr', '#/app/sonarr'],
    ['#/instance/sonarr/42', '#/app/sonarr/library/42'],
    ['#/instance/sonarr/add', '#/app/sonarr/library/add'],
    ['#/instance/sonarr/add?q=Foo%20Bar', '#/app/sonarr/library/add?q=Foo%20Bar'],
    ['#/instance/sonarr/wanted', '#/app/sonarr/wanted'],
    ['#/instance/sonarr/import', '#/app/sonarr/activity/import'],
    ['#/instance/sonarr/settings', '#/app/sonarr/settings'],
    ['#/instance/sonarr/settings/indexer', '#/app/sonarr/settings/indexer'],
    ['#/instance/radarr/settings/qualityprofile', '#/app/radarr/settings/qualityprofile'],
    ['#/instance/sonarr/settings/system', '#/app/sonarr/system/status'],
    ['#/instance/sonarr/settings/tasks', '#/app/sonarr/system/tasks'],
    ['#/instance/sonarr/settings/logs', '#/app/sonarr/system/logs'],
    ['#/instance/sonarr/settings/backup', '#/app/sonarr/system/backup'],
    ['#/instance/sonarr/settings/updates', '#/app/sonarr/system/updates'],
    ['#/instance/sonarr/settings/blocklist', '#/app/sonarr/activity/blocklist'],
  ];
  for (const [from, to] of cases) assert.equal(legacyTarget(from), to, from);
});

test('every old address that led to a page still leads to one', () => {
  const old = ['', '/42', '/add', '/add?q=x', '/wanted', '/import', '/settings', ...['mediamanagement', 'naming', 'rootfolder', 'qualityprofile', 'qualitydefinition', 'customformat', 'delayprofile', 'releaseprofile', 'indexer', 'downloadclient', 'notification', 'importlist', 'metadata', 'remotepathmapping', 'exclusions', 'tag', 'host', 'ui', 'system', 'tasks', 'logs', 'backup', 'updates', 'blocklist'].map((k) => `/settings/${k}`)];
  for (const type of ['sonarr', 'radarr']) {
    for (const rest of old) {
      const to = legacyTarget(`#/instance/x${rest}`);
      assert.ok(to, rest);
      const r = parseHash(to);
      assert.equal(r.page, 'app', rest);
      if (r.page === 'app') assert.ok(pageOf(type, r), `${type} ${rest}`);
    }
  }
});

test('unknown old addresses and new addresses are not redirected', () => {
  for (const h of ['#/instance/sonarr/nope', '#/instance/sonarr/settings/nope', '#/instance/sonarr/wanted/1', '#/instance/Bad', '#/instance/', '#/activity', '#/', '#/app/sonarr', '#/instance/sonarr/settings/constructor']) {
    assert.equal(legacyTarget(h), null, h);
  }
});

test('each app type opens on its home page, other types have no pages yet', () => {
  assert.equal(pageOf('sonarr', { page: 'app', id: 's' }), 'library');
  assert.equal(pageOf('radarr', { page: 'app', id: 'r', area: 'library', item: 3 }), 'detail');
  assert.equal(pageOf('radarr', { page: 'app', id: 'r', area: 'library', sub: 'add' }), 'add');
  assert.equal(pageOf('sonarr', { page: 'app', id: 's', area: 'activity' }), 'queue');
  assert.equal(pageOf('sonarr', { page: 'app', id: 's', area: 'activity', sub: 'blocklist' }), 'blocklist');
  assert.equal(pageOf('sonarr', { page: 'app', id: 's', area: 'system', sub: 'logs' }), 'system');
  assert.equal(pageOf('sabnzbd', { page: 'app', id: 'sab' }), 'queue');
  assert.equal(pageOf('sabnzbd', { page: 'app', id: 'sab', area: 'activity', sub: 'history' }), 'history');
  assert.equal(pageOf('sabnzbd', { page: 'app', id: 'sab', area: 'system', sub: 'logs' }), 'system');
  assert.equal(pageOf('sabnzbd', { page: 'app', id: 'sab', area: 'system', sub: 'status' }), 'system');
  assert.equal(pageOf('sabnzbd', { page: 'app', id: 'sab', area: 'settings', sub: 'servers' }), 'settings');
  assert.equal(pageOf('prowlarr', { page: 'app', id: 'p' }), 'indexers');
  for (const sub of ['status', 'tasks', 'backup', 'updates', 'logs']) assert.equal(pageOf('prowlarr', { page: 'app', id: 'p', area: 'system', sub }), 'system', sub);
  for (const r of [{ area: 'library' }, { area: 'activity', sub: 'blocklist' }, { area: 'system', sub: 'tasks' }, { area: 'settings' }, { area: 'calendar' }] as const) {
    if (r.area !== 'settings') assert.equal(pageOf('sabnzbd', { page: 'app', id: 'sab', ...r }), null, JSON.stringify(r));
    if (r.area !== 'system' && r.area !== 'settings') assert.equal(pageOf('prowlarr', { page: 'app', id: 'p', ...r }), null, JSON.stringify(r));
  }
  assert.equal(pageOf('seerr', { page: 'app', id: 'seerr' }), null);
});

test('detailHref leads to the detail page of a title in the library', () => {
  assert.equal(detailHref('radarr', 1451), hrefFor({ page: 'app', id: 'radarr', area: 'library', item: 1451 }));
  assert.deepEqual(parseHash(detailHref('sonarr_as', 7)), { page: 'app', id: 'sonarr_as', area: 'library', item: 7 });
});
