import { test } from 'node:test';
import assert from 'node:assert/strict';
import { icsOf } from './ics.ts';
import type { CalendarItem } from './calendar.ts';

const now = new Date(Date.UTC(2026, 10, 6, 12, 0, 5));

const episode = (over: Partial<CalendarItem> = {}): CalendarItem => ({
  key: 'tv/1', instance: 'tv', type: 'sonarr', kind: 'episode', title: 'Zeta', episode: 'S01E02', episodeTitle: 'Ep Two',
  date: '2026-11-20T01:00:00Z', status: 'missing', seriesId: 5, id: 1, ...over,
});

const movie = (over: Partial<CalendarItem> = {}): CalendarItem => ({
  key: 'movies/8/digital', instance: 'movies', type: 'radarr', kind: 'digital', title: 'Film',
  date: '2026-11-25T00:00:00Z', status: 'upcoming', movieId: 8, id: 8, ...over,
});

const unfold = (text: string) => text.replace(/\r\n /g, '');
const lines = (text: string) => unfold(text).split('\r\n');
const events = (text: string) => unfold(text).split('BEGIN:VEVENT\r\n').slice(1).map((e) => e.split('END:VEVENT')[0].split('\r\n').filter(Boolean));

test('an empty list gives a valid calendar without events', () => {
  const text = icsOf([], now);
  assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
  assert.ok(text.includes('\r\nVERSION:2.0\r\n'));
  assert.ok(/\r\nPRODID:.+\r\n/.test(text));
  assert.ok(!text.includes('VEVENT'));
});

test('every line ends with CRLF and no bare line feed exists', () => {
  const text = icsOf([episode(), movie()], now);
  assert.ok(!/(^|[^\r])\n/.test(text));
  assert.ok(text.endsWith('\r\n'));
});

test('each item becomes one event', () => {
  const text = icsOf([episode(), episode({ key: 'tv/2', id: 2 }), movie()], now);
  assert.equal(text.split('BEGIN:VEVENT').length - 1, 3);
  assert.equal(text.split('END:VEVENT').length - 1, 3);
});

test('an episode event has UID, stamp, start in UTC and an end after the runtime', () => {
  const [ev] = events(icsOf([episode({ runtime: 24 })], now));
  assert.ok(ev.includes('UID:tv/1@arrhub'));
  assert.ok(ev.includes('DTSTAMP:20261106T120005Z'));
  assert.ok(ev.includes('DTSTART:20261120T010000Z'));
  assert.ok(ev.includes('DTEND:20261120T012400Z'));
  assert.ok(ev.includes('SUMMARY:Zeta - S01E02 - Ep Two'));
});

test('an episode without runtime lasts thirty minutes', () => {
  const [ev] = events(icsOf([episode()], now));
  assert.ok(ev.includes('DTEND:20261120T013000Z'));
});

test('an episode that runs over midnight ends on the next day', () => {
  const [ev] = events(icsOf([episode({ date: '2026-12-31T23:30:00Z', runtime: 60 })], now));
  assert.ok(ev.includes('DTSTART:20261231T233000Z'));
  assert.ok(ev.includes('DTEND:20270101T003000Z'));
});

test('a cinema date is an all-day event ending on the next day', () => {
  for (const [kind, label] of [['cinema', 'In cinemas'], ['digital', 'Digital release'], ['physical', 'Physical release']] as const) {
    const [ev] = events(icsOf([movie({ kind })], now));
    assert.ok(ev.includes('UID:movies/8/digital@arrhub'));
    assert.ok(ev.includes('DTSTART;VALUE=DATE:20261125'), kind);
    assert.ok(ev.includes('DTEND;VALUE=DATE:20261126'), kind);
    assert.ok(ev.includes(`SUMMARY:Film (${label})`), kind);
    assert.ok(!ev.some((l) => l.startsWith('DTSTART:')));
  }
});

test('an all-day event at the end of a month ends on the first of the next month', () => {
  const [ev] = events(icsOf([movie({ date: '2026-11-30T00:00:00Z' })], now));
  assert.ok(ev.includes('DTSTART;VALUE=DATE:20261130'));
  assert.ok(ev.includes('DTEND;VALUE=DATE:20261201'));
  const [ny] = events(icsOf([movie({ date: '2026-12-31T00:00:00Z' })], now));
  assert.ok(ny.includes('DTEND;VALUE=DATE:20270101'));
});

test('parts without a value are left out of the summary', () => {
  assert.ok(events(icsOf([episode({ episodeTitle: undefined })], now))[0].includes('SUMMARY:Zeta - S01E02'));
  assert.ok(events(icsOf([episode({ episode: undefined })], now))[0].includes('SUMMARY:Zeta - Ep Two'));
  assert.ok(events(icsOf([episode({ episode: undefined, episodeTitle: undefined })], now))[0].includes('SUMMARY:Zeta'));
});

test('commas, semicolons, backslashes and line breaks are escaped', () => {
  const [ev] = events(icsOf([episode({ title: 'A, B; C\\D', episodeTitle: 'one\ntwo' })], now));
  assert.ok(ev.includes('SUMMARY:A\\, B\\; C\\\\D - S01E02 - one\\ntwo'));
});

test('lines longer than 75 characters are folded with CRLF and a space', () => {
  const text = icsOf([episode({ title: 'T'.repeat(200) })], now);
  const physical = text.split('\r\n');
  assert.ok(physical.every((l) => l.length <= 75), physical.filter((l) => l.length > 75).join('|'));
  assert.ok(physical.some((l) => l.startsWith(' ')));
  assert.ok(lines(text).includes(`SUMMARY:${'T'.repeat(200)} - S01E02 - Ep Two`));
});

test('a line of exactly 75 characters is not folded', () => {
  const title = 'x'.repeat(75 - 'SUMMARY:'.length - ' - S01E02 - Ep Two'.length);
  const text = icsOf([episode({ title })], now);
  const summary = text.split('\r\n').filter((l) => l.startsWith('SUMMARY:'));
  assert.equal(summary.length, 1);
  assert.equal(summary[0].length, 75);
  assert.ok(!text.split('\r\n').some((l) => l.startsWith(' ')));
});

test('the stamp uses UTC regardless of the local zone', () => {
  const [ev] = events(icsOf([movie()], new Date(Date.UTC(2027, 0, 2, 3, 4, 5))));
  assert.ok(ev.includes('DTSTAMP:20270102T030405Z'));
});
