import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sidebarOf, type SideItem } from './menu.ts';
import { pagesOf } from './settings.ts';
import { hrefFor, parseHash } from './router.ts';

const apps = [
  { id: 's', type: 'sonarr', name: 'Sonarr' },
  { id: 'r', type: 'radarr', name: 'Radarr' },
  { id: 'p', type: 'prowlarr', name: 'Prowlarr' },
  { id: 'n', type: 'sabnzbd', name: 'SABnzbd' },
];
const open = (hash: string): SideItem[] => sidebarOf(parseHash(hash), apps, true).apps.find((a) => a.open)!.items;
const names = (items: { label: string }[]) => items.map((i) => i.label);
const children = (hash: string) => names(open(hash).find((i) => i.active)!.children);

test('all apps stay in the list, only the chosen one opens', () => {
  const side = sidebarOf(parseHash('#/app/r'), apps, true);
  assert.deepEqual(names(side.apps.map((a) => ({ label: a.name }))), ['Sonarr', 'Radarr', 'Prowlarr', 'SABnzbd']);
  assert.deepEqual(side.apps.filter((a) => a.items.length).map((a) => a.id), ['r']);
});

test('the menus have the items and the order of the originals', () => {
  assert.deepEqual(names(open('#/app/s')), ['Series', 'Calendar', 'Activity', 'Wanted', 'Settings', 'System']);
  assert.deepEqual(names(open('#/app/r')), ['Movies', 'Calendar', 'Activity', 'Wanted', 'Settings', 'System']);
  assert.deepEqual(names(open('#/app/p')), ['Indexers', 'Search', 'History', 'Settings', 'System']);
  assert.deepEqual(children('#/app/s'), ['Add New', 'Library Import']);
  assert.deepEqual(children('#/app/r'), ['Add New', 'Library Import', 'Collections', 'Discover']);
  assert.deepEqual(children('#/app/p'), ['Stats']);
  assert.deepEqual(children('#/app/p/stats'), ['Stats']);
  assert.deepEqual(children('#/app/s/activity'), ['Queue', 'History', 'Blocklist']);
  assert.deepEqual(children('#/app/s/wanted'), ['Missing', 'Cutoff Unmet']);
  for (const id of ['s', 'r', 'p']) assert.deepEqual(children(`#/app/${id}/system`), ['Status', 'Tasks', 'Backup', 'Updates', 'Events', 'Log Files']);
});

test('the settings menus have the items and the order of the originals', () => {
  const common = ['Media Management', 'Profiles', 'Quality', 'Custom Formats', 'Indexers', 'Download Clients', 'Import Lists', 'Connect', 'Metadata'];
  assert.deepEqual(children('#/app/s/settings'), [...common, 'Metadata Source', 'Tags', 'General', 'UI']);
  assert.deepEqual(children('#/app/r/settings'), [...common, 'Tags', 'General', 'UI']);
  assert.deepEqual(children('#/app/p/settings'), ['Indexers', 'Apps', 'Download Clients', 'Notifications', 'Tags', 'General', 'UI']);
});

test('the library is open without a marked child, a child is marked on its own page', () => {
  const series = open('#/app/s')[0];
  assert.ok(series.active && series.children.every((c) => !c.active));
  assert.equal(open('#/app/s/library/add')[0].children.find((c) => c.active)?.label, 'Add New');
  assert.equal(open('#/app/p/stats')[0].children[0].active, true);
  assert.equal(open('#/app/p')[0].children[0].active, false);
});

test('merged pages hold the sections of the original in its order', () => {
  const parts = (type: string, key: string) => pagesOf(type, 'settings', true).find((p) => p.key === key)!.parts.map((s) => s.key);
  for (const type of ['sonarr', 'radarr']) {
    assert.deepEqual(parts(type, 'mediamanagement'), ['naming', 'mediamanagement', 'rootfolder']);
    assert.deepEqual(parts(type, 'qualityprofile'), ['qualityprofile', 'delayprofile', 'releaseprofile']);
    assert.deepEqual(parts(type, 'downloadclient'), ['downloadclient', 'remotepathmapping']);
    assert.deepEqual(parts(type, 'importlist'), ['importlist', 'exclusions']);
  }
  assert.deepEqual(parts('prowlarr', 'applications'), ['applications', 'appprofile']);
});

test('no section is lost by merging', () => {
  for (const type of ['sonarr', 'radarr', 'prowlarr', 'sabnzbd'])
    for (const group of ['settings', 'system'] as const) {
      const keys = (merged: boolean) => pagesOf(type, group, merged).flatMap((p) => p.parts.map((s) => s.key));
      for (const key of keys(false)) assert.ok(keys(true).includes(key), `${type} ${group} ${key}`);
      assert.equal(new Set(keys(true)).size, keys(true).length);
    }
});

test('the address of a merged section opens the page that holds it', () => {
  assert.equal(children('#/app/s/settings').includes('Naming'), false);
  const marked = (sub: string) => open(`#/app/s/settings/${sub}`).find((i) => i.active)!.children.find((c) => c.active)?.label;
  assert.equal(marked('naming'), 'Media Management');
  assert.equal(marked('delayprofile'), 'Profiles');
  assert.equal(marked('remotepathmapping'), 'Download Clients');
  assert.equal(marked('exclusions'), 'Import Lists');
});

test('every link of the menu leads to a page', () => {
  for (const a of apps)
    for (const hash of [`#/app/${a.id}`, `#/app/${a.id}/settings`, `#/app/${a.id}/system`, `#/app/${a.id}/activity`])
      for (const i of sidebarOf(parseHash(hash), apps, true).apps.find((x) => x.open)!.items)
        for (const l of [i, ...i.children]) assert.equal(hrefFor(parseHash(l.href)), l.href);
});
