import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarUrl, monthGrid } from './calendar.ts';

const plain = '/api/calendar?start=2026-10-25&end=2026-12-07';

test('without an instance the calendar request stays exactly as before', () => {
  assert.equal(calendarUrl(monthGrid(2026, 10)), plain);
  assert.equal(calendarUrl(monthGrid(2026, 10), undefined), plain);
});

test('an instance is appended as an encoded instance parameter', () => {
  assert.equal(calendarUrl(monthGrid(2026, 10), 'tv'), plain + '&instance=tv');
  assert.equal(calendarUrl(monthGrid(2026, 10), 'a&b/c'), plain + '&instance=a%26b%2Fc');
});
