import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterLogin, clampRunes, loginView, mayStartOIDC, newPasswordProblem, screenFor, setupSteps, type AuthStatus } from './auth.ts';

const base: AuthStatus = { mode: 'local', modeLocked: false, setupRequired: false, setupOpen: false, authenticated: false };

test('local mode without password shows the setup', () => {
  assert.equal(screenFor({ ...base, mode: 'local', setupRequired: true, authenticated: false }), 'setup');
});

test('local mode with password but no session shows the login', () => {
  assert.equal(screenFor({ ...base, mode: 'local', setupRequired: false, authenticated: false }), 'login');
});

test('a valid session shows the app', () => {
  assert.equal(screenFor({ ...base, mode: 'local', setupRequired: false, authenticated: true, username: 'admin' }), 'app');
});

test('mode none shows the app even without a password', () => {
  assert.equal(screenFor({ ...base, mode: 'none', setupRequired: true, authenticated: true }), 'app');
  assert.equal(screenFor({ ...base, mode: 'none', setupRequired: false, authenticated: true }), 'app');
});

test('new passwords need 10 characters and a matching repeat', () => {
  assert.match(newPasswordProblem('short', 'short'), /10 characters/);
  assert.match(newPasswordProblem('ääääääääää'.slice(0, 9), 'ääääääääää'.slice(0, 9)), /10 characters/);
  assert.equal(newPasswordProblem('ääääääääää', 'ääääääääää'), '');
  assert.match(newPasswordProblem('long enough!', 'long enough?'), /do not match/);
  assert.equal(newPasswordProblem('long enough!', 'long enough!'), '');
});

test('clampRunes counts characters, not UTF-16 units', () => {
  assert.equal(clampRunes('abcdef', 3), 'abc');
  assert.equal(clampRunes('😀😀😀😀', 3), '😀😀😀');
  assert.equal(clampRunes('abc', 3), 'abc');
});

test('the setup starts with the language and asks for a mode only when there is a choice', () => {
  assert.deepEqual(setupSteps(['local', 'none']), ['lang', 'choose']);
  assert.deepEqual(setupSteps(['local']), ['lang', 'local']);
  assert.deepEqual(setupSteps(['none']), ['lang', 'none']);
});

test('oidc mode without password shows the setup, with password the login', () => {
  assert.equal(screenFor({ ...base, mode: 'oidc', setupRequired: true }), 'setup');
  assert.equal(screenFor({ ...base, mode: 'oidc' }), 'login');
  assert.equal(screenFor({ ...base, mode: 'oidc', authenticated: true, username: 'alice' }), 'app');
});

test('oidc mode redirects unless the emergency, error or signed-out page is open', () => {
  assert.deepEqual(loginView('oidc', ''), { view: 'redirect' });
  assert.deepEqual(loginView('oidc', '#/app/sonarr/library'), { view: 'redirect' });
  assert.deepEqual(loginView('oidc', '#/login/local'), { view: 'local' });
  assert.deepEqual(loginView('oidc', '#/login/signedout'), { view: 'signedout' });
  assert.equal(loginView('oidc', '#/login/failed/unreachable').view, 'failed');
  assert.match((loginView('oidc', '#/login/failed/unreachable') as { reason: string }).reason, /cannot be reached/);
  assert.match((loginView('oidc', '#/login/failed/<b>x</b>') as { reason?: string }).reason ?? 'redirect', /redirect/);
  assert.match((loginView('oidc', '#/login/failed/whatever') as { reason: string }).reason, /failed/);
  assert.match((loginView('oidc', '#/login/failed/constructor') as { reason: string }).reason, /failed/);
});

test('local mode always shows the local login', () => {
  for (const h of ['', '#/login/signedout', '#/login/failed/denied']) assert.deepEqual(loginView('local', h), { view: 'local' });
});

test('after the login the login pages lead to the overview', () => {
  assert.equal(afterLogin('#/login/local'), '#/');
  assert.equal(afterLogin('#/login/signedout'), '#/');
  assert.equal(afterLogin('#/calendar'), '#/calendar');
});

function memoryStore(): Pick<Storage, 'getItem' | 'setItem'> {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

test('a second automatic OIDC start within 10 seconds is held back', () => {
  const store = memoryStore();
  assert.equal(mayStartOIDC(store, 1_000_000), true);
  assert.equal(mayStartOIDC(store, 1_009_999), false);
  assert.equal(mayStartOIDC(store, 1_010_000), true);
  assert.equal(mayStartOIDC(store, 1_015_000), false);
});

test('an automatic OIDC start a while later is allowed again', () => {
  const store = memoryStore();
  assert.equal(mayStartOIDC(store, 5_000), true);
  assert.equal(mayStartOIDC(store, 60_000), true);
});

test('no automatic OIDC start when the browser blocks storage', () => {
  const blocked = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('SecurityError'); } };
  assert.equal(mayStartOIDC(blocked, 1_000_000), false);
});

test('the loop failure explains cookies and HTTPS behind a proxy', () => {
  const v = loginView('oidc', '#/login/failed/loop');
  assert.equal(v.view, 'failed');
  assert.match(v.view === 'failed' ? v.reason : '', /cookies/);
  assert.match(v.view === 'failed' ? v.reason : '', /X-Forwarded-Proto/);
});
