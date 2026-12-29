import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sectionLabel, sectionsFor } from './settings.ts';
import { appMenu, routeOf } from './menu.ts';
import { pageOf } from './apps.ts';
import { hrefFor, parseHash } from './router.ts';
import { useLang } from './i18n.ts';
import { recordDef } from './records.ts';
import { areaBase, switches, syncAppsCall, syncLevels, type Provider } from './providers.ts';
import { hostRisky } from './host.ts';
import { infoFor } from './fieldinfo.ts';
import { read } from '../testkit.ts';
import { germanApps } from '../lang/apps.sample.ts';

const order = ['indexerproxy', 'applications', 'appprofile', 'downloadclient', 'notification', 'tag', 'host', 'ui'];

test('Prowlarr settings follow the original: proxies, apps, sync profiles, download clients, notifications, tags, general, UI', () => {
  assert.deepEqual(sectionsFor('prowlarr').map((s) => s.key), order);
  useLang('en');
  assert.deepEqual(sectionsFor('prowlarr').map(sectionLabel), ['Indexer Proxies', 'Applications', 'Sync Profiles', 'Download Clients', 'Notifications', 'Tags', 'General', 'UI']);
  useLang('de', germanApps);
  assert.deepEqual(sectionsFor('prowlarr').map(sectionLabel), ['Indexer-Proxies', 'Anwendungen', 'Sync-Profile', 'Download-Clients', 'Benachrichtigungen', 'Tags', 'Allgemein', 'Oberfläche']);
  useLang('en');
  assert.equal(sectionLabel(sectionsFor('sonarr').find((s) => s.key === 'notification')!), 'Connections');
});

test('the Prowlarr menu has Settings before System and every settings page opens', () => {
  assert.deepEqual(appMenu('prowlarr').map((m) => m.area).slice(-2), ['settings', 'system']);
  const settings = appMenu('prowlarr').find((m) => m.area === 'settings')!;
  assert.deepEqual(settings.children!.map((c) => c.sub), order.filter((k) => k !== 'appprofile'));
  for (const c of settings.children!) {
    const r = routeOf('p', c);
    assert.deepEqual(parseHash(hrefFor(r)), r);
    assert.equal(pageOf('prowlarr', r), 'settings');
  }
  assert.equal(pageOf('prowlarr', { page: 'app', id: 'p', area: 'settings', sub: 'mediamanagement' }), null);
});

test('apps and indexer proxies are provider areas on API v1', () => {
  assert.equal(sectionsFor('prowlarr').find((s) => s.key === 'applications')!.kind, 'provider');
  assert.equal(sectionsFor('prowlarr').find((s) => s.key === 'indexerproxy')!.kind, 'provider');
  assert.equal(areaBase('p', 'prowlarr', 'applications'), '/api/i/p/api/v1/applications');
  assert.equal(areaBase('p', 'prowlarr', 'indexerproxy'), '/api/i/p/api/v1/indexerproxy');
});

test('the app sync runs the command ApplicationIndexerSync', () => {
  assert.deepEqual(syncAppsCall('/api/i/p/api/v1'), { method: 'POST', path: '/api/i/p/api/v1/command', body: { name: 'ApplicationIndexerSync' } });
});

test('the sync level offers the three levels of Prowlarr in both languages', () => {
  useLang('en');
  assert.deepEqual(syncLevels(), [
    { value: 'disabled', name: 'Disabled' },
    { value: 'addOnly', name: 'Add and Remove Only' },
    { value: 'fullSync', name: 'Full Sync' },
  ]);
  useLang('de', germanApps);
  assert.deepEqual(syncLevels().map((l) => l.name), ['Deaktiviert', 'Nur hinzufügen und entfernen', 'Vollständige Synchronisierung']);
  useLang('en');
});

test('an indexer proxy shows no health switches, a notification does', () => {
  const proxy = { name: '', implementation: 'FlareSolverr', implementationName: 'FlareSolverr', fields: [], onHealthIssue: false, supportsOnHealthIssue: false, includeHealthWarnings: false, tags: [] } as Provider;
  assert.deepEqual(switches(proxy), []);
  const note = { name: '', implementation: 'Discord', implementationName: 'Discord', fields: [], onGrab: false, supportsOnGrab: true, includeManualGrabs: false, onHealthIssue: false, supportsOnHealthIssue: true, includeHealthWarnings: false, tags: [] } as Provider;
  assert.deepEqual(switches(note).map((s) => s.key), ['onGrab', 'includeManualGrabs', 'onHealthIssue', 'includeHealthWarnings']);
  useLang('de', germanApps);
  assert.equal(switches(note)[1].label, 'Manuelle Abrufe einbeziehen');
  useLang('en');
});

test('sync profiles are records with RSS, searches and minimum seeders', () => {
  const def = recordDef('appprofile', 'prowlarr')!;
  assert.equal(def.path, 'appprofile');
  assert.deepEqual(def.fields.map((f) => f.key), ['name', 'enableRss', 'enableInteractiveSearch', 'enableAutomaticSearch', 'minimumSeeders']);
  assert.deepEqual(def.fresh(), { name: '', enableRss: true, enableInteractiveSearch: true, enableAutomaticSearch: true, minimumSeeders: 1 });
  assert.equal(def.title({ name: 'Standard' }), 'Standard');
  assert.ok(recordDef('tag', 'prowlarr'));
});

const prowlarrHost = ['bindAddress', 'port', 'sslPort', 'enableSsl', 'launchBrowser', 'authenticationMethod', 'authenticationRequired', 'allowedHosts', 'analyticsEnabled', 'username', 'password', 'passwordConfirmation', 'logLevel', 'logSizeLimit', 'consoleLogLevel', 'branch', 'apiKey', 'sslCertPath', 'sslCertPassword', 'urlBase', 'trustedNetworks', 'instanceName', 'applicationUrl', 'updateAutomatically', 'updateMechanism', 'updateScriptPath', 'proxyEnabled', 'proxyType', 'proxyHostname', 'proxyPort', 'proxyUsername', 'proxyPassword', 'proxyBypassFilter', 'proxyBypassLocalAddresses', 'certificateValidation', 'backupFolder', 'backupInterval', 'backupRetention', 'historyCleanupDays', 'trustCgnatIpAddresses'];

test('Prowlarr general: port, bind address, login, API key, SSL and URL base need a confirmation, the rest does not', () => {
  for (const k of ['port', 'bindAddress', 'authenticationMethod', 'authenticationRequired', 'username', 'password', 'apiKey', 'enableSsl', 'sslPort', 'sslCertPath', 'sslCertPassword', 'urlBase']) assert.ok(hostRisky(k), k);
  for (const k of ['instanceName', 'applicationUrl', 'historyCleanupDays', 'launchBrowser', 'logLevel', 'proxyEnabled', 'backupInterval', 'analyticsEnabled']) assert.ok(!hostRisky(k), k);
});

test('every field of the Prowlarr general and UI settings has a German label', () => {
  useLang('de', germanApps);
  for (const k of prowlarrHost) assert.ok(infoFor('host', k, 'prowlarr')?.label, k);
  assert.equal(infoFor('host', 'historyCleanupDays', 'prowlarr')!.label, 'Verlaufsbereinigung');
  for (const k of ['firstDayOfWeek', 'calendarWeekColumnHeader', 'shortDateFormat', 'longDateFormat', 'timeFormat', 'showRelativeDates', 'enableColorImpairedMode', 'uiLanguage', 'theme']) assert.ok(infoFor('ui', k, 'prowlarr')?.label, k);
  useLang('en');
});

test('Prowlarr has no auto tagging, the apps page has the sync button', () => {
  assert.match(read('pages/ArrSettings.svelte'), /section\.key === 'tag' && instance\.type !== 'prowlarr'/);
  const src = read('components/ProviderArea.svelte');
  assert.match(src, /syncAppsCall\(api\)/);
  assert.match(src, /t\('prov\.syncApps'\)/);
  assert.match(src, /syncLevels\(\)/);
});
