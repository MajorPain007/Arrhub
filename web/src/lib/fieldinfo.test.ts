import { test } from 'node:test';
import assert from 'node:assert/strict';
import { infoFor } from './fieldinfo.ts';

test('permissions fields of Sonarr are advanced and grouped', () => {
  const i = infoFor('mediamanagement', 'setPermissionsLinux', 'sonarr')!;
  assert.equal(i.label, 'Set Permissions');
  assert.equal(i.advanced, true);
  assert.equal(i.group, 'Permissions');
  assert.equal(infoFor('mediamanagement', 'chmodFolder', 'sonarr')!.label, 'chmod Folder');
  assert.equal(infoFor('mediamanagement', 'chownGroup', 'radarr')!.label, 'chown Group');
});

test('importing fields carry unit and group', () => {
  const i = infoFor('mediamanagement', 'minimumFreeSpaceWhenImporting', 'sonarr')!;
  assert.equal(i.label, 'Minimum Free Space');
  assert.equal(i.unit, 'MB');
  assert.equal(i.group, 'Importing');
  assert.equal(i.help, 'Prevent import if it would leave less than this amount of disk space available');
});

test('the unmonitor field is named per app and is not advanced', () => {
  const s = infoFor('mediamanagement', 'autoUnmonitorPreviouslyDownloadedEpisodes', 'sonarr')!;
  assert.equal(s.label, 'Unmonitor Deleted Episodes');
  assert.ok(!s.advanced);
  assert.equal(s.group, 'File Management');
  assert.equal(s.help, 'Episodes deleted from disk are automatically unmonitored in Sonarr');
  const r = infoFor('mediamanagement', 'autoUnmonitorPreviouslyDownloadedMovies', 'radarr')!;
  assert.equal(r.label, 'Unmonitor Deleted Movies');
  assert.ok(!r.advanced);
  assert.equal(r.help, 'Movies deleted from disk are automatically unmonitored in Radarr');
});

test('app placeholders are replaced and series becomes movie for Radarr', () => {
  assert.equal(infoFor('mediamanagement', 'skipFreeSpaceCheckWhenImporting', 'sonarr')!.help, 'Use when Sonarr is unable to detect free space of your root folder');
  assert.equal(infoFor('mediamanagement', 'skipFreeSpaceCheckWhenImporting', 'radarr')!.help, 'Use when Radarr is unable to detect free space of your root folder');
  assert.equal(infoFor('mediamanagement', 'createEmptySeriesFolders', 'sonarr')!.label, 'Create Empty Series Folders');
  assert.equal(infoFor('mediamanagement', 'createEmptyMovieFolders', 'radarr')!.help, 'Create missing movie folders during disk scan');
  assert.equal(infoFor('mediamanagement', 'rescanAfterRefresh', 'sonarr')!.label, 'Rescan Series Folder after Refresh');
  assert.equal(infoFor('mediamanagement', 'rescanAfterRefresh', 'radarr')!.label, 'Rescan Movie Folder after Refresh');
  assert.equal(infoFor('mediamanagement', 'enableMediaInfo', 'sonarr')!.label, 'Analyse video files');
  assert.equal(infoFor('mediamanagement', 'enableMediaInfo', 'radarr')!.label, 'Analyze video files');
});

test('no placeholder survives in any known help text', () => {
  const keys = ['skipFreeSpaceCheckWhenImporting', 'copyUsingHardlinks', 'importExtraFiles', 'enableMediaInfo', 'recycleBin', 'deleteEmptyFolders'];
  for (const type of ['sonarr', 'radarr']) {
    for (const key of keys) {
      const i = infoFor('mediamanagement', key, type)!;
      assert.doesNotMatch(`${i.label} ${i.help ?? ''}`, /\{App\}/, `${type} ${key}`);
    }
  }
});

test('naming fields', () => {
  const r = infoFor('naming', 'renameEpisodes', 'sonarr')!;
  assert.equal(r.label, 'Rename Episodes');
  assert.equal(r.group, 'Episode Naming');
  assert.equal(infoFor('naming', 'renameMovies', 'radarr')!.label, 'Rename Movies');
  assert.ok(!infoFor('naming', 'seasonFolderFormat', 'sonarr')!.advanced);
  assert.equal(infoFor('naming', 'seriesFolderFormat', 'sonarr')!.advanced, true);
  assert.equal(infoFor('naming', 'movieFolderFormat', 'radarr')!.advanced, true);
  assert.equal(infoFor('naming', 'standardEpisodeFormat', 'sonarr')!.label, 'Standard Episode Format');
});

test('indexer options', () => {
  assert.equal(infoFor('indexer', 'minimumAge', 'sonarr')!.unit, 'minutes');
  assert.equal(infoFor('indexer', 'retention', 'sonarr')!.unit, 'days');
  assert.equal(infoFor('indexer', 'maximumSize', 'sonarr')!.unit, 'MB');
  assert.equal(infoFor('indexer', 'rssSyncInterval', 'sonarr')!.advanced, true);
  assert.ok(!infoFor('indexer', 'minimumAge', 'sonarr')!.advanced);
  assert.equal(infoFor('indexer', 'availabilityDelay', 'radarr')!.unit, 'days');
  assert.equal(infoFor('indexer', 'preferIndexerFlags', 'radarr')!.label, 'Prefer Indexer Flags');
  assert.equal(infoFor('indexer', 'availabilityDelay', 'sonarr'), undefined);
});

test('download client handling groups', () => {
  const s = infoFor('downloadclient', 'enableCompletedDownloadHandling', 'sonarr')!;
  assert.equal(s.group, 'Completed Download Handling');
  assert.equal(s.advanced, true);
  assert.equal(infoFor('downloadclient', 'autoRedownloadFailed', 'sonarr')!.group, 'Completed Download Handling');
  assert.equal(infoFor('downloadclient', 'autoRedownloadFailed', 'radarr')!.group, 'Failed Download Handling');
  assert.equal(infoFor('downloadclient', 'autoRedownloadFailedFromInteractiveSearch', 'radarr')!.group, 'Failed Download Handling');
  assert.equal(infoFor('downloadclient', 'enableCompletedDownloadHandling', 'radarr')!.group, 'Completed Download Handling');
  const c = infoFor('downloadclient', 'checkForFinishedDownloadInterval', 'radarr')!;
  assert.equal(c.unit, 'minutes');
  assert.equal(c.advanced, true);
  assert.equal(infoFor('downloadclient', 'checkForFinishedDownloadInterval', 'sonarr'), undefined);
});

test('import list option', () => {
  const i = infoFor('importlist', 'listSyncLevel', 'sonarr')!;
  assert.equal(i.label, 'Clean Library Level');
  assert.equal(i.advanced, true);
  assert.match(i.help!, /^Series in library will be handled/);
  assert.match(infoFor('importlist', 'listSyncLevel', 'radarr')!.help!, /^Movies in library will be handled/);
  assert.equal(infoFor('importlist', 'listSyncTag', 'sonarr')!.label, 'List Sync Tag');
  assert.equal(infoFor('importlist', 'listSyncTag', 'radarr'), undefined);
});

test('general settings', () => {
  const l = infoFor('host', 'logSizeLimit', 'sonarr')!;
  assert.equal(l.unit, 'MB');
  assert.equal(l.advanced, true);
  assert.equal(l.group, 'Logging');
  const b = infoFor('host', 'backupInterval', 'radarr')!;
  assert.equal(b.unit, 'days');
  assert.equal(b.group, 'Backups');
  assert.equal(infoFor('host', 'bindAddress', 'sonarr')!.advanced, true);
  assert.equal(infoFor('host', 'bindAddress', 'sonarr')!.group, 'Host');
  const p = infoFor('host', 'proxyEnabled', 'sonarr')!;
  assert.equal(p.label, 'Use Proxy');
  assert.equal(p.group, 'Proxy');
  assert.equal(infoFor('host', 'logLevel', 'sonarr')!.group, 'Logging');
  assert.equal(infoFor('host', 'updateMechanism', 'sonarr')!.group, 'Updates');
});

test('UI settings are never advanced', () => {
  const t = infoFor('ui', 'timeFormat', 'sonarr')!;
  assert.equal(t.label, 'Time Format');
  assert.equal(t.group, 'Dates');
  for (const k of ['firstDayOfWeek', 'theme', 'showRelativeDates']) assert.ok(!infoFor('ui', k, 'sonarr')!.advanced, k);
  assert.equal(infoFor('ui', 'movieRuntimeFormat', 'radarr')!.group, 'Movies');
  assert.equal(infoFor('ui', 'movieRuntimeFormat', 'sonarr'), undefined);
});

test('unknown keys and wrong paths give nothing', () => {
  assert.equal(infoFor('mediamanagement', 'fooBar', 'sonarr'), undefined);
  assert.equal(infoFor('naming', 'setPermissionsLinux', 'sonarr'), undefined);
});

test('the shared naming fields sit in the group of the app', () => {
  assert.equal(infoFor('naming', 'colonReplacementFormat', 'sonarr')!.group, 'Episode Naming');
  assert.equal(infoFor('naming', 'colonReplacementFormat', 'radarr')!.group, 'Movie Naming');
  assert.equal(infoFor('naming', 'movieFolderFormat', 'radarr')!.group, 'Movie Naming');
});

test('script and extra file settings belong to Importing', () => {
  assert.equal(infoFor('mediamanagement', 'scriptImportPath', 'sonarr')!.label, 'Import Script Path');
  assert.equal(infoFor('mediamanagement', 'extraFileExtensions', 'radarr')!.group, 'Importing');
});

test('fields the originals explain in the wiki carry the link', () => {
  assert.equal(infoFor('host', 'allowedHosts', 'prowlarr')?.link, 'https://wiki.servarr.com/prowlarr/settings#host');
  assert.equal(infoFor('indexer', 'rssSyncInterval', 'sonarr')?.link, 'https://wiki.servarr.com/sonarr/faq#how-does-sonarr-find-episodes');
  assert.equal(infoFor('indexer', 'rssSyncInterval', 'radarr')?.link, 'https://wiki.servarr.com/radarr/faq#how-does-radarr-work');
  assert.equal(infoFor('host', 'port', 'sonarr')?.link, undefined);
});
