import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageOf } from './apps.ts';
import { appMenu, segmentsOf, sidebarOf } from './menu.ts';
import { hrefFor, legacyTarget, parseHash, type AppRoute, type Route } from './router.ts';

const apps = [
  { id: 'tv', type: 'sonarr', name: 'Sonarr' },
  { id: 'film', type: 'radarr', name: 'Radarr' },
  { id: 'sab', type: 'sabnzbd', name: 'SABnzbd' },
  { id: 'prow', type: 'prowlarr', name: 'Prowlarr' },
];

const labels = (list: { label: string }[]) => list.map((e) => e.label);

test('fixed entries of the sidebar come in the specified order', () => {
  const s = sidebarOf({ page: 'overview' }, apps);
  assert.deepEqual(labels(s.arrhub), ['Dashboard', 'Activity', 'Calendar', 'Logs']);
  assert.deepEqual(labels(s.bottom), ['Settings', 'Diagnostics', 'API']);
  assert.deepEqual(s.arrhub.map((e) => e.href), ['#/', '#/activity', '#/calendar', '#/logs']);
  assert.deepEqual(s.bottom.map((e) => e.href), ['#/settings', '#/diagnostics', '#/api']);
});

test('the active fixed entry follows the page', () => {
  const pages: [Route, string][] = [
    [{ page: 'overview' }, 'Dashboard'],
    [{ page: 'activity' }, 'Activity'],
    [{ page: 'calendar' }, 'Calendar'],
    [{ page: 'logs' }, 'Logs'],
    [{ page: 'settings' }, 'Settings'],
    [{ page: 'diagnostics' }, 'Diagnostics'],
    [{ page: 'api' }, 'API'],
  ];
  for (const [route, label] of pages) {
    const s = sidebarOf(route, apps);
    const active = [...s.arrhub, ...s.bottom].filter((e) => e.active);
    assert.deepEqual(labels(active), [label], label);
  }
});

test('apps keep the given order and only the current one is open', () => {
  const s = sidebarOf({ page: 'app', id: 'film' }, apps);
  assert.deepEqual(s.apps.map((a) => a.id), ['tv', 'film', 'sab', 'prow']);
  assert.deepEqual(s.apps.map((a) => a.href), apps.map((a) => hrefFor({ page: 'app', id: a.id })));
  assert.deepEqual(s.apps.map((a) => a.active), [false, true, false, false]);
  assert.deepEqual(s.apps.map((a) => a.open), [false, true, false, false]);
  for (const a of s.apps.filter((x) => x.id !== 'film')) assert.deepEqual(a.items, [], a.id);
  assert.ok(s.apps[1].items.length > 0);
  assert.deepEqual([...s.arrhub, ...s.bottom].filter((e) => e.active), []);
});

test('no app is open outside of an app route', () => {
  for (const route of [{ page: 'overview' }, { page: 'logs' }, { page: 'notfound' }] as Route[]) {
    const s = sidebarOf(route, apps);
    assert.ok(s.apps.every((a) => !a.active && !a.open && a.items.length === 0));
  }
  assert.deepEqual(sidebarOf({ page: 'overview' }, []).apps, []);
});

test('an unknown id opens no app', () => {
  const s = sidebarOf({ page: 'app', id: 'ghost' }, apps);
  assert.ok(s.apps.every((a) => !a.active && !a.open));
});

test('the open app lists its menu outline with one active entry', () => {
  const names = (type: string, id: string) => labels(sidebarOf({ page: 'app', id }, apps).apps.find((a) => a.id === id)!.items);
  assert.deepEqual(names('sonarr', 'tv'), ['Series', 'Calendar', 'Activity', 'Wanted', 'Settings', 'System']);
  assert.deepEqual(names('radarr', 'film'), ['Movies', 'Calendar', 'Activity', 'Wanted', 'Settings', 'System']);
  assert.deepEqual(names('sabnzbd', 'sab'), ['Activity', 'Settings', 'System']);
  assert.deepEqual(names('prowlarr', 'prow'), ['Indexers', 'Stats', 'Search', 'History', 'Settings', 'System']);
});

test('only the active entry carries children', () => {
  const route: AppRoute = { page: 'app', id: 'tv', area: 'activity' };
  const app = sidebarOf(route, apps).apps.find((a) => a.id === 'tv')!;
  const active = app.items.filter((i) => i.active);
  assert.deepEqual(labels(active), ['Activity']);
  assert.deepEqual(labels(active[0].children), ['Queue', 'History', 'Blocklist', 'Manual Import']);
  assert.deepEqual(active[0].children.map((c) => c.active), [true, false, false, false]);
  for (const i of app.items.filter((x) => !x.active)) assert.deepEqual(i.children, [], i.label);
});

test('the active child follows the sub page', () => {
  const route: AppRoute = { page: 'app', id: 'tv', area: 'wanted', sub: 'cutoff' };
  const app = sidebarOf(route, apps).apps.find((a) => a.id === 'tv')!;
  const wanted = app.items.find((i) => i.label === 'Wanted')!;
  assert.ok(wanted.active);
  assert.deepEqual(wanted.children.map((c) => [c.label, c.active]), [['Missing', false], ['Cutoff Unmet', true]]);
});

test('the app home opens its default entry', () => {
  const app = sidebarOf({ page: 'app', id: 'tv' }, apps).apps.find((a) => a.id === 'tv')!;
  assert.deepEqual(labels(app.items.filter((i) => i.active)), ['Series']);
  assert.deepEqual(app.items.find((i) => i.active)!.children.map((c) => c.active), [true, false, false]);
});

test('exactly one entry and at most one child is active in every area', () => {
  for (const a of apps) {
    for (const m of appMenu(a.type)) {
      const app = sidebarOf({ page: 'app', id: a.id, area: m.area }, apps).apps.find((x) => x.id === a.id)!;
      assert.equal(app.items.filter((i) => i.active).length, 1, `${a.type} ${m.label}`);
      assert.equal(app.items.flatMap((i) => i.children).filter((c) => c.active).length, m.children ? 1 : 0, `${a.type} ${m.label}`);
    }
  }
});

test('every link of the sidebar resolves to an existing page', () => {
  const routes: Route[] = [{ page: 'overview' }];
  for (const a of apps) {
    routes.push({ page: 'app', id: a.id });
    for (const m of appMenu(a.type)) {
      routes.push({ page: 'app', id: a.id, area: m.area });
      for (const c of m.children ?? []) routes.push(c.sub ? { page: 'app', id: a.id, area: c.area, sub: c.sub } : { page: 'app', id: a.id, area: c.area });
    }
  }
  const types = new Map(apps.map((a) => [a.id, a.type]));
  for (const route of routes) {
    const s = sidebarOf(route, apps);
    const hrefs = [...s.arrhub, ...s.bottom].map((e) => e.href);
    for (const a of s.apps) hrefs.push(a.href, ...a.items.flatMap((i) => [i.href, ...i.children.map((c) => c.href)]));
    for (const h of hrefs) {
      const r = parseHash(h);
      assert.notEqual(r.page, 'notfound', h);
      if (r.page === 'app') {
        const type = types.get(r.id)!;
        if (type === 'sonarr' || type === 'radarr') assert.notEqual(pageOf(type, r), null, h);
      }
    }
  }
});

test('old instance addresses still redirect', () => {
  assert.equal(legacyTarget('#/instance/sonarr/settings/blocklist'), '#/app/sonarr/activity/blocklist');
  assert.equal(legacyTarget('#/instance/sonarr/42'), '#/app/sonarr/library/42');
});

test('segments are the children of the active group', () => {
  const lib = segmentsOf('sonarr', { page: 'app', id: 'tv', area: 'library' }, 'tv');
  assert.deepEqual(lib.map((s) => [s.label, s.active]), [['Library', true], ['Add New', false], ['Library Import', false]]);
  assert.deepEqual(lib.map((s) => s.href), ['#/app/tv/library', '#/app/tv/library/add', '#/app/tv/library/import']);
  const wanted = segmentsOf('sonarr', { page: 'app', id: 'tv', area: 'wanted', sub: 'cutoff' }, 'tv');
  assert.deepEqual(wanted.map((s) => [s.label, s.active]), [['Missing', false], ['Cutoff Unmet', true]]);
});

test('a detail page keeps the library segment active', () => {
  const s = segmentsOf('sonarr', { page: 'app', id: 'tv', area: 'library', item: 7 }, 'tv');
  assert.deepEqual(s.map((x) => [x.label, x.active]), [['Library', true], ['Add New', false], ['Library Import', false]]);
});

test('segments of the home page and of radarr follow the menu', () => {
  assert.deepEqual(segmentsOf('radarr', { page: 'app', id: 'film' }, 'film').map((s) => s.label), ['Library', 'Add New', 'Library Import', 'Collections', 'Discover']);
  assert.deepEqual(segmentsOf('sonarr', { page: 'app', id: 'tv', area: 'activity', sub: 'import' }, 'tv').map((s) => [s.label, s.active]), [['Queue', false], ['History', false], ['Blocklist', false], ['Manual Import', true]]);
});

test('settings, system and groupless areas have no segments', () => {
  assert.deepEqual(segmentsOf('sonarr', { page: 'app', id: 'tv', area: 'settings', sub: 'tags' }, 'tv'), []);
  assert.deepEqual(segmentsOf('sonarr', { page: 'app', id: 'tv', area: 'system', sub: 'logs' }, 'tv'), []);
  assert.deepEqual(segmentsOf('sonarr', { page: 'app', id: 'tv', area: 'calendar' }, 'tv'), []);
  assert.deepEqual(segmentsOf('prowlarr', { page: 'app', id: 'prow' }, 'prow'), []);
});

test('segments are empty outside of an app route', () => {
  assert.deepEqual(segmentsOf('sonarr', { page: 'overview' }, 'tv'), []);
  assert.deepEqual(segmentsOf('sonarr', { page: 'logs' }, 'tv'), []);
  assert.deepEqual(segmentsOf('sonarr', { page: 'notfound' }, 'tv'), []);
});

test('sabnzbd activity has queue and history segments', () => {
  assert.deepEqual(segmentsOf('sabnzbd', { page: 'app', id: 'sab', area: 'activity', sub: 'history' }, 'sab').map((s) => [s.label, s.active]), [['Queue', false], ['History', true]]);
});
