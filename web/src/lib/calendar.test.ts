import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byDay, calendarUrl, colorOf, dayKey, monthGrid, type CalendarItem } from './calendar.ts';

test('a month grid starts on Monday and fills whole weeks', () => {
  const grid = monthGrid(2026, 10);
  assert.equal(grid.length, 6);
  assert.ok(grid.every((w) => w.length === 7));
  assert.equal(grid[0][0].day, '2026-10-26');
  assert.equal(grid[0][0].inMonth, false);
  assert.equal(grid[0][6].day, '2026-11-01');
  assert.equal(grid[0][6].inMonth, true);
  assert.equal(grid[5][6].day, '2026-12-06');
  assert.equal(grid.flat().filter((c) => c.inMonth).length, 30);
});

test('a month that starts on Monday has no leading days and february can take four weeks', () => {
  assert.equal(monthGrid(2027, 1)[0][0].day, '2027-02-01');
  assert.equal(monthGrid(2027, 1).length, 4);
});

test('the calendar request covers the whole grid plus one day on each side for the time zone', () => {
  assert.equal(calendarUrl(monthGrid(2026, 10)), '/api/calendar?start=2026-10-25&end=2026-12-07');
  assert.equal(calendarUrl(monthGrid(2027, 1)), '/api/calendar?start=2027-01-31&end=2027-03-01');
});

test('items are grouped by local day', () => {
  const at = (iso: string): CalendarItem => ({ key: iso, instance: 'a', type: 'sonarr', kind: 'episode', title: 't', date: iso, status: 'missing', id: 1 });
  const noon = new Date(2026, 10, 20, 12).toISOString();
  const evening = new Date(2026, 10, 20, 21).toISOString();
  const next = new Date(2026, 10, 21, 9).toISOString();
  const days = byDay([at(noon), at(evening), at(next)]);
  assert.equal(days.get('2026-11-20')?.length, 2);
  assert.equal(days.get('2026-11-21')?.length, 1);
  assert.equal(dayKey(new Date(2026, 0, 5)), '2026-01-05');
});

test('every instance gets its own colour by position and colours repeat after six', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  assert.equal(colorOf('a', ids), 'var(--c1)');
  assert.equal(colorOf('f', ids), 'var(--c6)');
  assert.equal(colorOf('g', ids), 'var(--c1)');
  assert.equal(colorOf('unknown', ids), 'var(--c1)');
});
