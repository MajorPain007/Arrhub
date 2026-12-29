import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, messageOf, onUnauthorized, request } from './api.ts';
import { own as texts, useLang, t } from './i18n.ts';
import { germanApps } from '../lang/apps.sample.ts';

const codes = [
  'login_required',
  'wrong_login',
  'wrong_password',
  'setup_closed',
  'password_exists',
  'password_short',
  'username_length',
  'mode_locked',
  'no_login',
  'oidc_needs_login',
  'oidc_incomplete',
  'oidc_test_failed',
  'too_many',
  'key_change',
  'sab_route',
  'sab_mail_retype',
  'sab_server_retype',
  'rss_link_gone',
  'body_too_large',
  'unreachable',
  'wrong_code',
  'wrong_passkey',
  'login_expired',
  'confirm_login',
  'passkey_unavailable',
];

const originalFetch = globalThis.fetch;

beforeEach(() => {
  onUnauthorized(() => {});
  useLang('en');
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  useLang('en');
});

test('every error code has an English and a German text', () => {
  for (const code of codes) {
    for (const lang of ['en', 'de'] as const) {
      const text = (texts[lang] as Record<string, unknown>)[`error.${code}`];
      assert.ok(typeof text === 'string' && text.length > 0, `error.${code} missing in ${lang}`);
    }
  }
});

test('ApiError keeps code and args and defaults them to undefined', () => {
  const e = new ApiError(429, 'too many logins', [], 'too_many', { seconds: '30' });
  assert.equal(e.code, 'too_many');
  assert.deepEqual(e.args, { seconds: '30' });
  const plain = new ApiError(500, 'boom');
  assert.equal(plain.code, undefined);
  assert.equal(plain.args, undefined);
  assert.deepEqual(plain.failures, []);
});

test('request puts code and args of a JSON error answer into the ApiError', async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error: 'too many logins, try again in 30 s', code: 'too_many', args: { seconds: '30' } }), {
      status: 429,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;
  await assert.rejects(request('POST', '/api/auth/login', {}), (e: unknown) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.status, 429);
    assert.equal(e.message, 'too many logins, try again in 30 s');
    assert.equal(e.code, 'too_many');
    assert.deepEqual(e.args, { seconds: '30' });
    return true;
  });
});

test('request leaves code undefined when the answer has none', async () => {
  globalThis.fetch = (async () =>
    new Response('{"error":"name is missing"}', { status: 400, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;
  await assert.rejects(request('GET', '/api/x'), (e: unknown) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.code, undefined);
    assert.equal(e.args, undefined);
    return true;
  });
});

test('messageOf shows the German text for a code in German', () => {
  useLang('de', germanApps);
  const msg = messageOf(new ApiError(401, 'wrong username or password', [], 'wrong_login'));
  assert.ok(msg.length > 0);
  assert.notEqual(msg, 'wrong username or password');
  assert.equal(msg, t('error.wrong_login'));
});

test('messageOf puts args into the German text', () => {
  useLang('de', germanApps);
  const msg = messageOf(new ApiError(429, 'too many logins, try again in 30 s', [], 'too_many', { seconds: '30' }));
  assert.notEqual(msg, 'too many logins, try again in 30 s');
  assert.ok(msg.includes('30'), msg);
  assert.ok(!msg.includes('{seconds}'), msg);
});

test('messageOf keeps the English message without a code in German', () => {
  useLang('de', germanApps);
  assert.equal(messageOf(new ApiError(400, 'name is missing')), 'name is missing');
});

test('messageOf keeps the English message for an unknown code', () => {
  useLang('de', germanApps);
  assert.equal(messageOf(new ApiError(400, 'something odd', [], 'no_such_code_xyz')), 'something odd');
});

test('messageOf gives a non-empty English text for a code in English', () => {
  useLang('en');
  const msg = messageOf(new ApiError(401, 'wrong username or password', [], 'wrong_login'));
  assert.ok(msg.length > 0);
  assert.equal(msg, t('error.wrong_login'));
});

test('messageOf still handles plain errors and other values', () => {
  useLang('de', germanApps);
  assert.equal(messageOf(new Error('plain')), 'plain');
  assert.equal(messageOf('text'), 'text');
});
