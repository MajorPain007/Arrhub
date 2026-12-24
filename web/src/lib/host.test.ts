import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hostRisky, movesApp, riskyChanges } from './host.ts';

const original = (): Record<string, unknown> => ({
  bindAddress: '*',
  port: 8989,
  sslPort: 9898,
  enableSsl: false,
  launchBrowser: true,
  authenticationMethod: 'external',
  authenticationRequired: 'enabled',
  allowedHosts: '',
  analyticsEnabled: true,
  username: '',
  password: '',
  passwordConfirmation: '',
  logLevel: 'debug',
  logSizeLimit: 1,
  consoleLogLevel: '',
  branch: 'main',
  apiKey: '(hidden)',
  sslCertPath: '',
  sslCertPassword: '',
  urlBase: '',
  trustedNetworks: '',
  instanceName: 'Sonarr',
  applicationUrl: '',
  updateAutomatically: false,
  updateMechanism: 'docker',
  updateScriptPath: '',
  proxyEnabled: false,
  proxyType: 'http',
  proxyHostname: '',
  proxyPort: 8080,
  proxyUsername: '',
  proxyPassword: '',
  proxyBypassFilter: '',
  proxyBypassLocalAddresses: true,
  certificateValidation: 'enabled',
  backupFolder: 'Backups',
  backupInterval: 7,
  backupRetention: 28,
  trustCgnatIpAddresses: false,
  id: 1,
});

test('port, bind, authentication, API key, SSL and the other protected keys are risky', () => {
  for (const key of [
    'bindAddress', 'port', 'sslPort', 'enableSsl', 'sslCertPath', 'sslKeyPath', 'sslCertPassword',
    'authenticationMethod', 'authenticationRequired', 'username', 'password', 'passwordConfirmation',
    'apiKey', 'urlBase', 'trustedNetworks', 'allowedHosts', 'updateScriptPath',
  ]) {
    assert.equal(hostRisky(key), true, key);
  }
});

test('every key starting with oidc is risky', () => {
  for (const key of ['oidc', 'oidcClientId', 'oidcAuthority', 'oidcScopes']) assert.equal(hostRisky(key), true, key);
});

test('the other settings are not risky', () => {
  for (const key of ['instanceName', 'logLevel', 'analyticsEnabled', 'proxyHostname', 'backupInterval', 'id', 'branch', 'applicationUrl']) {
    assert.equal(hostRisky(key), false, key);
  }
});

test('riskyChanges names only changed risky fields, null and empty are the same', () => {
  assert.deepEqual(riskyChanges(original(), { ...original(), instanceName: 'Serien', logLevel: 'info' }), []);
  assert.deepEqual(riskyChanges(original(), { ...original(), port: 1, urlBase: '/sonarr', instanceName: 'x' }).sort(), ['port', 'urlBase']);
  assert.deepEqual(riskyChanges({ username: null, oidcClientId: 'a' }, { username: '', oidcClientId: 'b' }), ['oidcClientId']);
  assert.deepEqual(riskyChanges({ port: 1 }, { port: 1, brandNew: 2, oidcNew: 'x' }), []);
});

test('movesApp is true for the fields that change the address', () => {
  assert.equal(movesApp(['username', 'urlBase']), true);
  assert.equal(movesApp(['username', 'password', 'sslCertPath']), false);
  assert.equal(movesApp([]), false);
});

test('the check ignores the spelling of the key and covers the CGNAT trust switch', () => {
  assert.equal(hostRisky('Port'), true);
  assert.equal(hostRisky('APIKEY'), true);
  assert.equal(hostRisky('OidcAuthority'), true);
  assert.equal(hostRisky('trustCgnatIpAddresses'), true);
});
