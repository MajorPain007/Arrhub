import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailySeries, lastDays, sortPatternKey } from './sab.ts';

test('the daily values of a server fill every day of the range, days without downloads are zero', () => {
  const daily = { '2026-12-01': 100, '2026-12-03': 300, '2026-11-30': 9 };
  assert.deepEqual(dailySeries(daily, '2026-12-01', '2026-12-04'), [
    { date: '2026-12-01', bytes: 100 },
    { date: '2026-12-02', bytes: 0 },
    { date: '2026-12-03', bytes: 300 },
    { date: '2026-12-04', bytes: 0 },
  ]);
  assert.deepEqual(dailySeries(undefined, '2026-12-31', '2027-01-01'), [{ date: '2026-12-31', bytes: 0 }, { date: '2027-01-01', bytes: 0 }]);
});

test('a reversed, broken or empty range has no days, a range longer than a year keeps the last 366 days', () => {
  assert.deepEqual(dailySeries({}, '2026-12-04', '2026-12-01'), []);
  assert.deepEqual(dailySeries({}, '', '2026-12-01'), []);
  assert.deepEqual(dailySeries({}, '2026-13-45', '2026-12-01'), []);
  const long = dailySeries({}, '1900-01-01', '2026-12-31');
  assert.equal(long.length, 366);
  assert.equal(long.at(-1)?.date, '2026-12-31');
});

test('the default range is the last 30 days up to today like SABnzbd', () => {
  assert.deepEqual(lastDays(new Date(2026, 11, 13, 1, 0)), { start: '2026-11-13', end: '2026-12-13' });
});

test('the pattern key lists the placeholders of SABnzbd with what they give', () => {
  const patterns = sortPatternKey().flatMap((g) => g.rows.flatMap((r) => r.patterns));
  for (const p of ['%sn', '%s.n', '%title', '%r', '%y', '%decade', '%0m', '%0d', '%0s', '%0e', '%en', '%ext', '%fn', '%dn', '{TEXT}', '%1', '%GI<property>']) assert.ok(patterns.includes(p), p);
  assert.equal(new Set(patterns).size, patterns.length);
});
