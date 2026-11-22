import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hostLocked, hostPayload } from './host.ts';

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

test('port, bind, authentication, API key, SSL and the other protected keys are locked', () => {
  for (const key of [
    'bindAddress', 'port', 'sslPort', 'enableSsl', 'sslCertPath', 'sslKeyPath', 'sslCertPassword',
    'authenticationMethod', 'authenticationRequired', 'username', 'password', 'passwordConfirmation',
    'apiKey', 'urlBase', 'trustedNetworks', 'allowedHosts', 'updateScriptPath',
  ]) {
    assert.equal(hostLocked(key), true, key);
  }
});

test('every key starting with oidc is locked', () => {
  for (const key of ['oidc', 'oidcClientId', 'oidcAuthority', 'oidcScopes']) assert.equal(hostLocked(key), true, key);
});

test('the other settings are not locked', () => {
  for (const key of ['instanceName', 'logLevel', 'analyticsEnabled', 'proxyHostname', 'backupInterval', 'id', 'branch', 'applicationUrl']) {
    assert.equal(hostLocked(key), false, key);
  }
});

test('editable values are taken over', () => {
  const out = hostPayload(original(), { ...original(), instanceName: 'Serien', logLevel: 'info', backupInterval: 3, analyticsEnabled: false });
  assert.deepEqual(out, { ...original(), instanceName: 'Serien', logLevel: 'info', backupInterval: 3, analyticsEnabled: false });
});

test('locked values always keep the original, whether edited, removed or unknown', () => {
  const edited: Record<string, unknown> = { ...original(), port: 1, bindAddress: '127.0.0.1', apiKey: 'x', authenticationMethod: 'none', enableSsl: true, oidcClientId: 'y', urlBase: '/sonarr' };
  delete edited.username;
  delete edited.trustedNetworks;
  assert.deepEqual(hostPayload(original(), edited), original());
  assert.deepEqual(hostPayload({ ...original(), oidcClientId: 'a' }, { ...original(), oidcClientId: 'b' }), { ...original(), oidcClientId: 'a' });
});

test('keys only in the edited object are ignored, keys missing there keep the original', () => {
  const edited = { instanceName: 'Serien', brandNew: 1 };
  const out = hostPayload(original(), edited);
  assert.equal('brandNew' in out, false);
  assert.deepEqual(out, { ...original(), instanceName: 'Serien' });
});

test('the inputs are not changed', () => {
  const o = original();
  const e = { ...original(), port: 5, logLevel: 'info' };
  hostPayload(o, e);
  assert.deepEqual(o, original());
  assert.deepEqual(e, { ...original(), port: 5, logLevel: 'info' });
});

test('locking ignores the spelling of the key and covers the CGNAT trust switch', () => {
  assert.equal(hostLocked('Port'), true);
  assert.equal(hostLocked('APIKEY'), true);
  assert.equal(hostLocked('OidcAuthority'), true);
  assert.equal(hostLocked('trustCgnatIpAddresses'), true);
  assert.deepEqual(hostPayload({ Port: 1, instanceName: 'a' }, { Port: 2, instanceName: 'b' }), { Port: 1, instanceName: 'b' });
});
