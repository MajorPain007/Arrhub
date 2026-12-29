import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBase, deleteCall, isDisabled, saveCall, switches, testCall, triggersOf, type Provider } from './providers.ts';

const sab: Provider = {
  id: 22,
  name: 'SABnzbd',
  implementation: 'Sabnzbd',
  implementationName: 'SABnzbd',
  enable: true,
  protocol: 'usenet',
  priority: 1,
  removeCompletedDownloads: true,
  fields: [{ name: 'apiKey', type: 'textbox', privacy: 'apiKey', value: '********' }],
};

test('each area is reached through the proxy of the instance', () => {
  assert.equal(areaBase('sonarr', 'sonarr', 'downloadclient'), '/api/i/sonarr/api/v3/downloadclient');
  assert.equal(areaBase('radarr-4k', 'radarr', 'notification'), '/api/i/radarr-4k/api/v3/notification');
});

test('saving a new provider posts it, an existing one is put to its id, warnings can be forced', () => {
  const fresh = { ...sab, id: undefined };
  assert.deepEqual(saveCall('/b', fresh, false), { method: 'POST', path: '/b' });
  assert.deepEqual(saveCall('/b', sab, false), { method: 'PUT', path: '/b/22' });
  assert.deepEqual(saveCall('/b', sab, true), { method: 'PUT', path: '/b/22?forceSave=true' });
  assert.deepEqual(saveCall('/b', fresh, true), { method: 'POST', path: '/b?forceSave=true' });
});

test('test and delete go to the paths of the app', () => {
  assert.deepEqual(testCall('/b'), { method: 'POST', path: '/b/test' });
  assert.deepEqual(deleteCall('/b', 22), { method: 'DELETE', path: '/b/22' });
});

test('switches are the boolean settings of the provider without the read-only supports flags', () => {
  const n = { ...sab, onGrab: true, supportsOnGrab: true, onRename: false, supportsOnRename: false, includeHealthWarnings: false };
  assert.deepEqual(
    switches(n).map((s) => [s.key, s.label]),
    [
      ['enable', 'Enable'],
      ['removeCompletedDownloads', 'Remove Completed Downloads'],
      ['onGrab', 'On Grab'],
    ],
  );
  assert.deepEqual(switches({ ...n, onHealthRestored: true }).map((s) => s.key).slice(-2), ['includeHealthWarnings', 'onHealthRestored']);
});

test('a connection shows its active triggers, one that depends on another only together with it', () => {
  const off = { ...sab, enable: undefined, onGrab: false, onDownload: false, onUpgrade: true, onMovieFileDelete: false, onMovieFileDeleteForUpgrade: true, onHealthIssue: false, includeHealthWarnings: true };
  assert.deepEqual(triggersOf(off), []);
  assert.deepEqual(triggersOf({ ...off, onGrab: true, onDownload: true }), ['On Grab', 'On File Import', 'On File Upgrade']);
  assert.deepEqual(triggersOf({ ...off, onDownload: true, onUpgrade: false }), ['On File Import']);
  assert.deepEqual(triggersOf({ ...off, onGrab: true, supportsOnGrab: false }), []);
});

test('a provider counts as disabled when all of its enable switches are off', () => {
  assert.equal(isDisabled(sab), false);
  assert.equal(isDisabled({ ...sab, enable: false }), true);
  const indexer = { ...sab, enable: undefined, enableRss: false, enableAutomaticSearch: false, enableInteractiveSearch: true };
  assert.equal(isDisabled(indexer), false);
  assert.equal(isDisabled({ ...indexer, enableInteractiveSearch: false }), true);
  assert.equal(isDisabled({ ...sab, enable: undefined, onGrab: false }), false);
});
