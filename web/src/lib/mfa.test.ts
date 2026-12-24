import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from './api.ts';
import { useLang } from './i18n.ts';
import { groupSecret, needsConfirm, passkeyMessage, passkeyProblem } from './mfa.ts';

useLang('en');

test('passkeys only work at the public address in a browser that knows them', () => {
  const url = 'https://arrhub.example.com';
  assert.match(passkeyProblem(undefined, url, true), /ARRHUB_PUBLIC_URL/);
  assert.match(passkeyProblem(url, 'http://192.0.2.1:9797', true), /https:\/\/arrhub\.example\.com/);
  assert.match(passkeyProblem(url, url, false), /browser/);
  assert.equal(passkeyProblem(url, url, true), '');
});

test('the secret is shown in groups of four', () => {
  assert.equal(groupSecret('ABCDEFGHIJ'), 'ABCD EFGH IJ');
  assert.equal(groupSecret('ABCDEFGH'), 'ABCD EFGH');
});

test('browser errors of a passkey become plain words', () => {
  assert.match(passkeyMessage(Object.assign(new Error('x'), { name: 'NotAllowedError' })), /cancelled/);
  assert.match(passkeyMessage(Object.assign(new Error('x'), { name: 'InvalidStateError' })), /already/);
  assert.equal(passkeyMessage(new Error('boom')), 'boom');
});

test('only the missing fresh login asks for the password again', () => {
  assert.equal(needsConfirm(new ApiError(403, 'x', [], 'confirm_login')), true);
  assert.equal(needsConfirm(new ApiError(403, 'x', [], 'wrong_code')), false);
});
