import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateText } from './format.ts';
import { when } from './tokens.ts';
import { useLang } from './i18n.ts';
import { germanApps } from '../lang/apps.sample.ts';

test('a token that was never used says never', () => {
  assert.equal(when(undefined), 'Never');
  assert.equal(when(''), 'Never');
});

test('a timestamp is shown as local date and time', () => {
  const shown = when('2026-11-20T10:30:00Z');
  assert.notEqual(shown, 'Never');
  assert.match(shown, /2026/);
  assert.equal(shown, when('2026-11-20T10:30:00Z'));
  assert.notEqual(shown, when('2026-11-21T10:30:00Z'));
});

test('a date without time shows no clock time and the same day in every time zone', () => {
  const home = process.env.TZ;
  try {
    for (const zone of ['America/Los_Angeles', 'UTC', 'Pacific/Auckland']) {
      process.env.TZ = zone;
      assert.equal(when('2026-12-01'), dateText(new Date(2026, 11, 1)), zone);
    }
  } finally {
    if (home === undefined) delete process.env.TZ;
    else process.env.TZ = home;
  }
  assert.notEqual(when('2026-12-01'), when('2026-12-01T10:30:00Z'));
});

test('a timestamp at midnight UTC keeps its clock time', () => {
  assert.notEqual(when('2026-12-16T00:00:00Z'), when('2026-12-16'));
});

test('a token that was never used says so in the chosen language', () => {
  useLang('de', germanApps);
  assert.equal(when(undefined), 'Nie');
  useLang('en');
  assert.equal(when(undefined), 'Never');
});
