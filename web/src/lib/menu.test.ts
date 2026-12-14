import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queueFor, type Queue } from './activity.ts';
import { pageOf } from './apps.ts';
import { appMenu, barOf, isActive, overviewSidebar, place, routeOf } from './menu.ts';
import { hrefFor, parseHash } from './router.ts';

const types = ['sonarr', 'radarr', 'sabnzbd', 'prowlarr', 'seerr'];

test('Sonarr and Radarr have the structure of the original apps', () => {
  const labels = (type: string) => appMenu(type).map((m) => m.label);
  assert.deepEqual(labels('sonarr'), ['Series', 'Calendar', 'Activity', 'Wanted', 'Settings', 'System']);
  assert.deepEqual(labels('radarr'), ['Movies', 'Calendar', 'Activity', 'Wanted', 'Settings', 'System']);
  const children = (type: string, label: string) => appMenu(type).find((m) => m.label === label)?.children?.map((c) => c.label);
  assert.deepEqual(children('sonarr', 'Series'), ['Library', 'Add New', 'Library Import']);
  assert.deepEqual(children('radarr', 'Movies'), ['Library', 'Add New', 'Library Import', 'Collections', 'Discover']);
  assert.deepEqual(children('sonarr', 'Activity'), ['Queue', 'History', 'Blocklist', 'Manual Import']);
  assert.deepEqual(children('sonarr', 'Wanted'), ['Missing', 'Cutoff Unmet']);
  assert.deepEqual(children('sonarr', 'System'), ['Status', 'Tasks', 'Backup', 'Updates', 'Logs']);
  const settings = children('sonarr', 'Settings') ?? [];
  for (const l of ['Media Management', 'Profiles', 'Quality', 'Custom Formats', 'Indexers', 'Download Clients', 'Import Lists', 'Connect', 'Metadata', 'Tags', 'General', 'UI']) assert.ok(settings.includes(l), l);
  assert.ok(settings.includes('Release Profiles'));
  assert.ok((children('radarr', 'Settings') ?? []).includes('Release Profiles'));
  assert.ok(settings.includes('Metadata Source'));
});

test('SABnzbd and Prowlarr show only what exists, Seerr nothing', () => {
  assert.deepEqual(appMenu('sabnzbd').map((m) => [m.label, m.children?.map((c) => c.label)]), [['Activity', ['Queue', 'History']], ['Settings', ['General', 'Folders', 'Servers', 'Categories', 'Switches', 'Sorting', 'Notifications', 'Scheduling', 'RSS', 'Special']], ['System', ['Status', 'Logs']]]);
  assert.deepEqual(appMenu('prowlarr').map((m) => [m.label, m.children?.map((c) => c.label)]), [['Indexers', undefined], ['Stats', undefined], ['Search', undefined], ['History', undefined], ['Settings', ['Indexer Proxies', 'Apps', 'Sync Profiles', 'Download Clients', 'Notifications', 'Tags', 'General', 'UI']], ['System', ['Status', 'Tasks', 'Backup', 'Updates', 'Logs']]]);
  assert.deepEqual(appMenu('seerr'), []);
});

test('every menu point of every app leads to an existing page', () => {
  for (const type of types) {
    for (const m of appMenu(type)) {
      for (const it of [m, ...(m.children ?? [])]) {
        const r = routeOf('x', it);
        assert.deepEqual(parseHash(hrefFor(r)), r, `${type} ${it.label}`);
        assert.ok(pageOf(type, r), `${type} ${it.label} has no page`);
      }
    }
  }
});

test('exactly one point is active, the open group follows the address', () => {
  const active = (type: string, hash: string) => {
    const at = place(type, parseHash(hash));
    return appMenu(type).flatMap((m) => (m.children ?? [m]).filter((c) => isActive(c, at)).map((c) => `${m.label}/${c.label}`));
  };
  assert.deepEqual(active('sonarr', '#/app/x'), ['Series/Library']);
  assert.deepEqual(active('sonarr', '#/app/x/library/12'), ['Series/Library']);
  assert.deepEqual(active('sonarr', '#/app/x/library/add'), ['Series/Add New']);
  assert.deepEqual(active('sonarr', '#/app/x/calendar'), ['Calendar/Calendar']);
  assert.deepEqual(active('sonarr', '#/app/x/activity'), ['Activity/Queue']);
  assert.deepEqual(active('sonarr', '#/app/x/activity/import'), ['Activity/Manual Import']);
  assert.deepEqual(active('sonarr', '#/app/x/wanted/cutoff'), ['Wanted/Cutoff Unmet']);
  assert.deepEqual(active('sonarr', '#/app/x/settings'), ['Settings/Media Management']);
  assert.deepEqual(active('radarr', '#/app/x/settings/indexer'), ['Settings/Indexers']);
  assert.deepEqual(active('sonarr', '#/app/x/system'), ['System/Status']);
  assert.deepEqual(active('sabnzbd', '#/app/x'), ['Activity/Queue']);
  assert.deepEqual(active('prowlarr', '#/app/x'), ['Indexers/Indexers']);
  assert.deepEqual(active('prowlarr', '#/app/x/system/backup'), ['System/Backup']);
  const at = place('sonarr', parseHash('#/app/x/wanted/cutoff'));
  assert.deepEqual(appMenu('sonarr').filter((m) => isActive(m, at, true)).map((m) => m.label), ['Wanted']);
});

test('in an app the queue shows only its rows and its downloader, with the SAB part of its rows', () => {
  const q: Queue = {
    items: [
      { key: 's/1', instance: 's', title: 'A', sab: { instance: 'sab', nzoId: 'n1', category: 'tv', priority: 'Normal', status: 'Downloading' } },
      { key: 'r/1', instance: 'r', title: 'B' },
      { key: 'sab/n2', instance: 'sab', title: 'C', sab: { instance: 'sab', nzoId: 'n2', category: '*', priority: 'Normal', status: 'Paused' } },
    ] as Queue['items'],
    downloaders: [{ instance: 'sab', paused: false, speed: 0, speedLimit: 0, speedLimitPercent: 100 }],
    errors: [{ instance: 'r', error: 'r down' }, { instance: 'sab', error: 'sab slow' }],
  };
  assert.deepEqual(queueFor(q, 's').items.map((i) => i.key), ['s/1']);
  assert.deepEqual(queueFor(q, 's').downloaders, []);
  assert.deepEqual(queueFor(q, 'r').errors, [{ instance: 'r', error: 'r down' }]);
  const sab = queueFor(q, 'sab');
  assert.deepEqual(sab.items.map((i) => i.key), ['s/1', 'sab/n2']);
  assert.deepEqual(sab.downloaders.map((d) => d.instance), ['sab']);
  assert.deepEqual(sab.errors, [{ instance: 'sab', error: 'sab slow' }]);
});

test('the bottom bar of an app has its four main points and More for the rest', () => {
  const bar = barOf(parseHash('#/app/x/wanted'), { id: 'x', type: 'sonarr' });
  assert.deepEqual(bar.items.map((e) => e.label), ['Series', 'Calendar', 'Activity', 'Wanted']);
  assert.deepEqual(bar.more.map((e) => e.label), ['Settings', 'System']);
  assert.deepEqual(bar.items.filter((e) => e.active).map((e) => e.label), ['Wanted']);
  assert.equal(bar.items[0].href, '#/app/x/library');
  assert.equal(bar.moreActive, false);
});

test('an app with up to five points shows all of them and no More', () => {
  const bar = barOf(parseHash('#/app/x'), { id: 'x', type: 'sabnzbd' });
  assert.deepEqual(bar.items.map((e) => e.label), ['Activity', 'Settings', 'System']);
  assert.deepEqual(bar.more, []);
  assert.deepEqual(barOf(parseHash('#/app/x'), { id: 'x', type: 'seerr' }).items, []);
});

test('More is active when the page belongs to one of its points', () => {
  const bar = barOf(parseHash('#/app/x/settings/indexer'), { id: 'x', type: 'radarr' });
  assert.equal(bar.moreActive, true);
  assert.deepEqual(bar.items.filter((e) => e.active), []);
  assert.deepEqual(bar.more.filter((e) => e.active).map((e) => e.label), ['Settings']);
});

test('the bottom bar of the overview has the global pages and More with the rest', () => {
  const bar = barOf(parseHash('#/'));
  assert.deepEqual(bar.items.map((e) => [e.label, e.href]), [['Dashboard', '#/'], ['Activity', '#/activity'], ['Calendar', '#/calendar'], ['Logs', '#/logs']]);
  assert.deepEqual(bar.more.map((e) => e.href), ['#/settings', '#/diagnostics', '#/api']);
  assert.deepEqual(bar.items.filter((e) => e.active).map((e) => e.label), ['Dashboard']);
  assert.equal(barOf(parseHash('#/activity/history')).items[1].active, true);
  assert.equal(barOf(parseHash('#/diagnostics')).moreActive, true);
});

test('the overview sidebar has the global pages on top and the system pages below', () => {
  const side = overviewSidebar(parseHash('#/'));
  assert.deepEqual(side.top.map((e) => [e.label, e.href]), [['Dashboard', '#/'], ['Activity', '#/activity'], ['Calendar', '#/calendar'], ['Logs', '#/logs']]);
  assert.deepEqual(side.bottom.map((e) => [e.label, e.href]), [['Settings', hrefFor({ page: 'settings' })], ['Diagnostics', hrefFor({ page: 'diagnostics' })], ['API', hrefFor({ page: 'api' })]]);
});

test('exactly one sidebar entry is active on a global page, none in an app', () => {
  const activeOf = (hash: string) => {
    const side = overviewSidebar(parseHash(hash));
    return [...side.top, ...side.bottom].filter((e) => e.active).map((e) => e.label);
  };
  assert.deepEqual(activeOf('#/'), ['Dashboard']);
  assert.deepEqual(activeOf('#/calendar'), ['Calendar']);
  assert.deepEqual(activeOf('#/activity/history'), ['Activity']);
  assert.deepEqual(activeOf('#/logs'), ['Logs']);
  assert.deepEqual(activeOf('#/settings'), ['Settings']);
  assert.deepEqual(activeOf('#/diagnostics'), ['Diagnostics']);
  assert.deepEqual(activeOf('#/api'), ['API']);
  assert.deepEqual(activeOf('#/app/x'), []);
  assert.deepEqual(activeOf('#/app/x/calendar'), []);
});

test('the sidebar has no duplicate labels, icons or hrefs and no apps', () => {
  const side = overviewSidebar(parseHash('#/'));
  const all = [...side.top, ...side.bottom];
  assert.equal(all.length, 7);
  for (const key of ['label', 'icon', 'href'] as const) assert.equal(new Set(all.map((e) => e[key])).size, all.length, key);
  assert.ok(all.every((e) => !e.href.includes('/app/')));
});

test('the overview bar is the sidebar entries in the same order', () => {
  for (const hash of ['#/', '#/calendar', '#/diagnostics', '#/api', '#/app/x']) {
    const route = parseHash(hash);
    const side = overviewSidebar(route);
    const bar = barOf(route);
    assert.deepEqual([...bar.items, ...bar.more], [...side.top, ...side.bottom], hash);
    assert.ok(bar.items.length <= 5, hash);
  }
});
