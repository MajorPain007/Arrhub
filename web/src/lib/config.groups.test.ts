import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftOfConfig, fieldsOf, groupsOf, hostFieldsOf, shownFields, toConfig, type CfgField } from './config.ts';

const by = (fields: CfgField[]) => Object.fromEntries(fields.map((f) => [f.key, f]));
const keys = (fields: CfgField[]) => fields.map((f) => f.key);
const names = (f: CfgField) => f.options!.map((o) => o.name);
const field = (key: string, group: string, advanced = false): CfgField => ({ key, label: key, kind: 'text', locked: false, advanced, group });

const mm = {
  id: 1,
  chmodFolder: '755',
  fooBar: 'keep',
  setPermissionsLinux: false,
  recycleBin: '',
  minimumFreeSpaceWhenImporting: 100,
  createEmptySeriesFolders: false,
  autoUnmonitorPreviouslyDownloadedEpisodes: true,
  fileDate: 'none',
  copyUsingHardlinks: true,
};

test('known fields get the original label, help, unit, group and advanced flag', () => {
  const f = by(fieldsOf(mm, 'sonarr', undefined, 'mediamanagement'));
  assert.equal(f.setPermissionsLinux.label, 'Set Permissions');
  assert.equal(f.setPermissionsLinux.advanced, true);
  assert.equal(f.setPermissionsLinux.group, 'Permissions');
  assert.equal(f.minimumFreeSpaceWhenImporting.label, 'Minimum Free Space');
  assert.equal(f.minimumFreeSpaceWhenImporting.unit, 'MB');
  assert.equal(f.minimumFreeSpaceWhenImporting.group, 'Importing');
  assert.equal(f.minimumFreeSpaceWhenImporting.help, 'Prevent import if it would leave less than this amount of disk space available');
  assert.equal(f.autoUnmonitorPreviouslyDownloadedEpisodes.label, 'Unmonitor Deleted Episodes');
  assert.equal(f.autoUnmonitorPreviouslyDownloadedEpisodes.advanced, false);
  assert.equal(f.autoUnmonitorPreviouslyDownloadedEpisodes.group, 'File Management');
  assert.equal(f.chmodFolder.label, 'chmod Folder');
  assert.equal(f.createEmptySeriesFolders.group, 'Folders');
});

test('Radarr gets its own names', () => {
  const f = by(fieldsOf({ autoUnmonitorPreviouslyDownloadedMovies: true, fileDate: 'none', createEmptyMovieFolders: false }, 'radarr', undefined, 'mediamanagement'));
  assert.equal(f.autoUnmonitorPreviouslyDownloadedMovies.label, 'Unmonitor Deleted Movies');
  assert.deepEqual(names(f.fileDate), ['None', 'In Cinemas Date', 'Physical Release Date']);
  assert.deepEqual(f.fileDate.options!.map((o) => o.value), ['none', 'cinemas', 'release']);
});

test('unknown keys are readable, advanced and in the group Other', () => {
  const f = by(fieldsOf(mm, 'sonarr', undefined, 'mediamanagement'));
  assert.equal(f.fooBar.label, 'Foo bar');
  assert.equal(f.fooBar.advanced, true);
  assert.equal(f.fooBar.group, 'Other');
});

test('the order follows the original table with unknown keys at the end', () => {
  assert.deepEqual(keys(fieldsOf(mm, 'sonarr', undefined, 'mediamanagement')), [
    'createEmptySeriesFolders',
    'minimumFreeSpaceWhenImporting',
    'copyUsingHardlinks',
    'autoUnmonitorPreviouslyDownloadedEpisodes',
    'fileDate',
    'recycleBin',
    'setPermissionsLinux',
    'chmodFolder',
    'fooBar',
  ]);
});

test('Sonarr choices carry the original names', () => {
  const m = by(fieldsOf({ fileDate: 'none', downloadPropersAndRepacks: 'preferAndUpgrade', rescanAfterRefresh: 'always', episodeTitleRequired: 'always' }, 'sonarr', undefined, 'mediamanagement'));
  assert.deepEqual(names(m.fileDate), ['None', 'Local Air Date', 'UTC Air Date']);
  assert.deepEqual(names(m.downloadPropersAndRepacks), ['Prefer and Upgrade', 'Do not Upgrade Automatically', 'Do not Prefer']);
  assert.deepEqual(names(m.rescanAfterRefresh), ['Always', 'After Manual Refresh', 'Never']);
  assert.deepEqual(names(m.episodeTitleRequired), ['Always', 'Only for Bulk Season Releases', 'Never']);
});

test('naming choices', () => {
  const s = by(fieldsOf({ colonReplacementFormat: 4, multiEpisodeStyle: 5, renameEpisodes: true, seasonFolderFormat: 'a', seriesFolderFormat: 'b' }, 'sonarr', undefined, 'naming'));
  assert.deepEqual(names(s.colonReplacementFormat), ['Delete', 'Replace with Dash', 'Replace with Space Dash', 'Replace with Space Dash Space', 'Smart Replace', 'Custom']);
  assert.deepEqual(names(s.multiEpisodeStyle), ['Extend', 'Duplicate', 'Repeat', 'Scene', 'Range', 'Prefixed Range']);
  assert.equal(s.renameEpisodes.label, 'Rename Episodes');
  assert.equal(s.renameEpisodes.group, 'Episode Naming');
  assert.equal(s.seasonFolderFormat.advanced, false);
  assert.equal(s.seriesFolderFormat.advanced, true);
  const r = by(fieldsOf({ colonReplacementFormat: 'smart' }, 'radarr', undefined, 'naming'));
  assert.deepEqual(names(r.colonReplacementFormat), ['Delete', 'Replace with Dash', 'Replace with Space Dash', 'Replace with Space Dash Space', 'Smart Replace']);
});

test('indexer and download client options', () => {
  const i = by(fieldsOf({ minimumAge: 0, rssSyncInterval: 15, availabilityDelay: 0 }, 'radarr', undefined, 'indexer'));
  assert.equal(i.minimumAge.unit, 'minutes');
  assert.equal(i.rssSyncInterval.advanced, true);
  assert.equal(i.availabilityDelay.unit, 'days');
  const ds = by(fieldsOf({ enableCompletedDownloadHandling: true, autoRedownloadFailed: true }, 'sonarr', undefined, 'downloadclient'));
  assert.equal(ds.enableCompletedDownloadHandling.group, 'Completed Download Handling');
  assert.equal(ds.autoRedownloadFailed.group, 'Completed Download Handling');
  assert.ok(Object.values(ds).every((f) => f.advanced));
  const dr = by(fieldsOf({ enableCompletedDownloadHandling: true, autoRedownloadFailed: true }, 'radarr', undefined, 'downloadclient'));
  assert.equal(dr.autoRedownloadFailed.group, 'Failed Download Handling');
});

test('import list sync level choices differ per app', () => {
  const s = by(fieldsOf({ listSyncLevel: 'disabled', listSyncTag: 0 }, 'sonarr', undefined, 'importlist'));
  assert.equal(s.listSyncLevel.label, 'Clean Library Level');
  assert.deepEqual(names(s.listSyncLevel), ['Disabled', 'Log Only', 'Keep and Unmonitor Series', 'Keep and Tag Series']);
  const r = by(fieldsOf({ listSyncLevel: 'disabled' }, 'radarr', undefined, 'importlist'));
  assert.deepEqual(names(r.listSyncLevel), ['Disabled', 'Log Only', 'Keep and Unmonitor Movie', 'Remove Movie and Keep Files', 'Remove Movie and Delete Files']);
});

test('general settings', () => {
  const h = by(hostFieldsOf({ logSizeLimit: 1, backupInterval: 7, bindAddress: '*', proxyEnabled: false, certificateValidation: 'enabled', proxyType: 'http', logLevel: 'info', updateMechanism: 'docker', port: 8989 }, 'sonarr'));
  assert.ok(Object.values(h).every((f) => f.group));
  assert.equal(h.logSizeLimit.unit, 'MB');
  assert.equal(h.logSizeLimit.advanced, true);
  assert.equal(h.backupInterval.unit, 'days');
  assert.equal(h.bindAddress.advanced, true);
  assert.equal(h.proxyEnabled.label, 'Use Proxy');
  assert.equal(h.port.locked, true);
  assert.deepEqual(names(h.certificateValidation), ['Enabled', 'Disabled for Local Addresses', 'Disabled']);
  assert.deepEqual(names(h.proxyType), ['HTTP(S)', 'SOCKS4', 'SOCKS5']);
  assert.deepEqual(names(h.logLevel), ['Info', 'Debug', 'Trace']);
  assert.deepEqual(names(h.updateMechanism), ['Built-in', 'Script', 'External', 'Apt', 'Docker']);
});

test('UI choices', () => {
  const u = by(fieldsOf({ theme: 'auto', timeFormat: 'HH:mm', shortDateFormat: 'MMM D YYYY', longDateFormat: 'dddd, MMMM D YYYY', calendarWeekColumnHeader: 'ddd M/D', firstDayOfWeek: 0, movieRuntimeFormat: 'minutes' }, 'radarr', undefined, 'ui'));
  assert.deepEqual(names(u.theme), ['Auto', 'Light', 'Dark']);
  assert.deepEqual(names(u.timeFormat), ['5pm/5:30pm', '17:00/17:30']);
  assert.equal(u.shortDateFormat.options![0].name, 'Mar 25 2014');
  assert.equal(u.longDateFormat.options![0].name, 'Tuesday, March 25, 2014');
  assert.equal(u.calendarWeekColumnHeader.options![0].name, 'Tue 3/25');
  assert.deepEqual(names(u.movieRuntimeFormat), ['1h 15m', '75 mins']);
  assert.equal(u.theme.advanced, false);
  assert.equal(u.timeFormat.group, 'Dates');
});

test('unknown fields survive the round trip untouched', () => {
  const draft = draftOfConfig(mm);
  draft.chmodFolder = '775';
  const out = toConfig(mm, draft);
  assert.equal(out.fooBar, 'keep');
  assert.equal(out.chmodFolder, '775');
  assert.deepEqual(toConfig(mm, draftOfConfig(mm)), mm);
});

test('shownFields hides advanced fields unless switched on', () => {
  const fields = fieldsOf(mm, 'sonarr', undefined, 'mediamanagement');
  assert.deepEqual(keys(shownFields(fields, draftOfConfig(mm), false)), ['autoUnmonitorPreviouslyDownloadedEpisodes']);
  assert.deepEqual(keys(shownFields(fields, draftOfConfig(mm), true)), keys(fields));
});

test('the proxy fields follow the proxy switch', () => {
  const cfg = { proxyEnabled: false, proxyType: 'http', proxyHostname: '', proxyPort: 8080, proxyUsername: '', proxyPassword: '', proxyBypassFilter: '', proxyBypassLocalAddresses: true };
  const fields = fieldsOf(cfg, 'sonarr', undefined, 'host');
  assert.deepEqual(keys(shownFields(fields, { ...cfg }, true)), ['proxyEnabled']);
  assert.deepEqual(keys(shownFields(fields, { ...cfg, proxyEnabled: true }, true)).sort(), Object.keys(cfg).sort());
});

test('the format fields follow the rename switches', () => {
  const s = { renameEpisodes: false, standardEpisodeFormat: 'a', dailyEpisodeFormat: 'b', animeEpisodeFormat: 'c', seasonFolderFormat: 'd' };
  const sf = fieldsOf(s, 'sonarr', undefined, 'naming');
  assert.deepEqual(keys(shownFields(sf, { ...s }, true)), ['renameEpisodes', 'seasonFolderFormat']);
  assert.equal(shownFields(sf, { ...s, renameEpisodes: true }, true).length, 5);
  const r = { renameMovies: false, standardMovieFormat: 'a', movieFolderFormat: 'b' };
  const rf = fieldsOf(r, 'radarr', undefined, 'naming');
  assert.ok(!keys(shownFields(rf, { ...r }, true)).includes('standardMovieFormat'));
  assert.ok(keys(shownFields(rf, { ...r, renameMovies: true }, true)).includes('standardMovieFormat'));
});

test('the custom colon replacement shows only for Custom', () => {
  const cfg = { colonReplacementFormat: 4, customColonReplacementFormat: '' };
  const fields = fieldsOf(cfg, 'sonarr', undefined, 'naming');
  assert.ok(!keys(shownFields(fields, { ...cfg }, true)).includes('customColonReplacementFormat'));
  assert.ok(keys(shownFields(fields, { ...cfg, colonReplacementFormat: 5 }, true)).includes('customColonReplacementFormat'));
});

test('the list sync tag shows only for keep and tag', () => {
  const cfg = { listSyncLevel: 'disabled', listSyncTag: 0 };
  const fields = fieldsOf(cfg, 'sonarr', undefined, 'importlist');
  assert.ok(!keys(shownFields(fields, { ...cfg }, true)).includes('listSyncTag'));
  assert.ok(keys(shownFields(fields, { ...cfg, listSyncLevel: 'keepAndTag' }, true)).includes('listSyncTag'));
});

test('groups keep the order of first appearance, skip empty ones and put Other last', () => {
  const g = groupsOf([field('a', 'Other'), field('b', 'Two'), field('c', 'One'), field('d', 'Two')]);
  assert.deepEqual(g.map((x) => x.title), ['Two', 'One', 'Other']);
  assert.deepEqual(g[0].fields.map((f) => f.key), ['b', 'd']);
  assert.deepEqual(groupsOf([]), []);
  assert.deepEqual(groupsOf([field('a', 'Other')]).map((x) => x.title), ['Other']);
});

test('groups of the real fields: no empty group after hiding advanced fields', () => {
  const fields = fieldsOf(mm, 'sonarr', undefined, 'mediamanagement');
  const g = groupsOf(shownFields(fields, draftOfConfig(mm), false));
  assert.deepEqual(g.map((x) => x.title), ['File Management']);
  assert.ok(g.every((x) => x.fields.length > 0));
  const all = groupsOf(shownFields(fields, draftOfConfig(mm), true));
  assert.equal(all.at(-1)!.title, 'Other');
});
