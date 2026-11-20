import { test } from 'node:test';
import assert from 'node:assert/strict';
import { when } from './tokens.ts';

test('a token that was never used says never', () => {
  assert.equal(when(undefined), 'never');
  assert.equal(when(''), 'never');
});

test('a timestamp is shown as local date and time', () => {
  const shown = when('2026-11-20T10:30:00Z');
  assert.notEqual(shown, 'never');
  assert.match(shown, /2026/);
  assert.equal(shown, when('2026-11-20T10:30:00Z'));
  assert.notEqual(shown, when('2026-11-21T10:30:00Z'));
});
