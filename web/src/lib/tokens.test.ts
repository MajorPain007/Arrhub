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

test('a date without time shows no clock time and the same day in every time zone', () => {
  const expected = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date('2026-12-01T00:00:00Z'));
  assert.equal(when('2026-12-01'), expected);
  assert.notEqual(when('2026-12-01'), when('2026-12-01T10:30:00Z'));
});

test('a date the apps send as midnight UTC shows no clock time either', () => {
  assert.equal(when('2026-12-16T00:00:00Z'), when('2026-12-16'));
  assert.equal(when('2026-12-16T00:00:00.000Z'), when('2026-12-16'));
  assert.notEqual(when('2026-12-16T00:00:01Z'), when('2026-12-16'));
});
