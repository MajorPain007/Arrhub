import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dateText,
  dayText,
  firstWeekday,
  numberText,
  resolveFormats,
  sizeText,
  systemFormats,
  withoutYear,
  timeText,
  weekdayText,
  useFormats,
  type Formats,
} from './format.ts';

const none: Formats = { date: '', time: '', decimal: '', weekStart: '' };
const dec13 = new Date(2026, 11, 13, 14, 5);

const us = systemFormats('en-US');

function use(patch: Partial<ReturnType<typeof resolveFormats>>, lang: 'en' | 'de' = 'en') {
  useFormats({ ...resolveFormats(none, us, lang), ...patch });
}

test('like system takes date, clock, decimal and week start from the region', () => {
  assert.deepEqual(systemFormats('de-DE'), { date: 'DD.MM.YYYY', time: '24h', decimal: 'comma', weekStart: 'monday' });
  assert.deepEqual(systemFormats('en-US'), { date: 'MM/DD/YYYY', time: '12h', decimal: 'point', weekStart: 'sunday' });
  assert.deepEqual(systemFormats('en-GB'), { date: 'DD/MM/YYYY', time: '24h', decimal: 'point', weekStart: 'monday' });
  assert.deepEqual(systemFormats('sv-SE'), { date: 'YYYY-MM-DD', time: '24h', decimal: 'comma', weekStart: 'monday' });
});

test('like system follows the region, not the interface language', () => {
  assert.deepEqual(resolveFormats(none, systemFormats('de-DE'), 'en'), { lang: 'en', date: 'DD.MM.YYYY', time: '24h', decimal: 'comma', weekStart: 'monday' });
  assert.deepEqual(resolveFormats(none, us, 'de'), { lang: 'de', date: 'MM/DD/YYYY', time: '12h', decimal: 'point', weekStart: 'sunday' });
});

test('the choice wins over the system, field by field', () => {
  const choice: Formats = { date: 'DD.MM.YYYY', time: '24h', decimal: 'comma', weekStart: 'monday' };
  assert.deepEqual(resolveFormats(choice, us, 'en'), { lang: 'en', ...choice });
  assert.deepEqual(resolveFormats({ ...none, time: '24h' }, us, 'de'), { lang: 'de', date: 'MM/DD/YYYY', time: '24h', decimal: 'point', weekStart: 'sunday' });
});

test('withoutYear keeps day and month in the region order and punctuation', () => {
  const cases: [string, string][] = [
    ['DD.MM.YYYY', 'DD.MM.'], ['YYYY-MM-DD', 'MM-DD'], ['MM/DD/YYYY', 'MM/DD'], ['MMM D YYYY', 'MMM D'], ['DD MMM YYYY', 'DD MMM'],
    ['YYYY. MM. DD.', 'MM. DD.'], ['DD. MM. YYYY.', 'DD. MM.'], ['DD.MM.YYYY.', 'DD.MM.'], ['DD.MM.YYYY г.', 'DD.MM.'], ['YYYY/MM/DD', 'MM/DD'], ['AP YYYY-MM-DD', 'AP MM-DD'],
  ];
  for (const [pattern, day] of cases) assert.equal(withoutYear(pattern), day, pattern);
});

test('every region gives a pattern whose day form has no year and no stray space', () => {
  for (const region of ['de-DE', 'en-US', 'en-GB', 'fr-FR', 'fr-CA', 'nl-NL', 'hu-HU', 'ko-KR', 'hr-HR', 'sr-Latn-RS', 'bg-BG', 'ja-JP', 'pl-PL', 'cs-CZ', 'sv-SE']) {
    const day = withoutYear(systemFormats(region).date);
    assert.ok(!day.includes('YYYY') && day === day.trim() && /DD|D/.test(day) && /MM/.test(day), `${region}: ${day}`);
  }
});

test('without week info a few regions start on Sunday, the rest on Monday', () => {
  const info = Object.getOwnPropertyDescriptor(Intl.Locale.prototype, 'getWeekInfo');
  const field = Object.getOwnPropertyDescriptor(Intl.Locale.prototype, 'weekInfo');
  delete (Intl.Locale.prototype as { getWeekInfo?: unknown }).getWeekInfo;
  delete (Intl.Locale.prototype as { weekInfo?: unknown }).weekInfo;
  try {
    assert.equal(systemFormats('en-US').weekStart, 'sunday');
    assert.equal(systemFormats('ja-JP').weekStart, 'sunday');
    assert.equal(systemFormats('de-DE').weekStart, 'monday');
    assert.equal(systemFormats('en-GB').weekStart, 'monday');
  } finally {
    if (info) Object.defineProperty(Intl.Locale.prototype, 'getWeekInfo', info);
    if (field) Object.defineProperty(Intl.Locale.prototype, 'weekInfo', field);
  }
});

test('a region pattern prints like the fixed patterns', () => {
  useFormats(resolveFormats(none, systemFormats('de-DE'), 'de'));
  assert.equal(dateText(dec13), '13.12.2026');
  assert.equal(dayText(dec13), '13.12.');
  useFormats(resolveFormats(none, systemFormats('sv-SE'), 'en'));
  assert.equal(dateText(dec13), '2026-12-13');
  assert.equal(dayText(dec13), '12-13');
});

test('the switch shows date, time, sizes and week start as chosen whatever the browser language', () => {
  const choice: Formats = { date: 'DD.MM.YYYY', time: '24h', decimal: 'comma', weekStart: 'monday' };
  useFormats(resolveFormats(choice, us, 'en'));
  assert.equal(dateText(dec13), '13.12.2026');
  assert.equal(timeText(dec13), '14:05');
  assert.equal(sizeText(1.5 * 1024 ** 3), '1,5 GB');
  assert.equal(firstWeekday(), 1);
});

test('dateText follows each pattern', () => {
  const march5 = new Date(2026, 2, 5, 9, 5);
  use({ date: 'DD.MM.YYYY' }, 'de');
  assert.equal(dateText(dec13), '13.12.2026');
  assert.equal(dateText(march5), '05.03.2026');
  use({ date: 'YYYY-MM-DD' });
  assert.equal(dateText(dec13), '2026-12-13');
  use({ date: 'MM/DD/YYYY' });
  assert.equal(dateText(dec13), '12/13/2026');
  use({ date: 'MM/D/YYYY' });
  assert.equal(dateText(march5), '03/5/2026');
  use({ date: 'DD/MM/YYYY' });
  assert.equal(dateText(march5), '05/03/2026');
  use({ date: 'DD-MM-YYYY' });
  assert.equal(dateText(march5), '05-03-2026');
  use({ date: 'DD MMM YYYY' }, 'en');
  assert.equal(dateText(dec13), '13 Dec 2026');
  use({ date: 'MMM D YYYY' }, 'en');
  assert.equal(dateText(dec13), 'Dec 13 2026');
  assert.equal(dateText(march5), 'Mar 5 2026');
});

test('the short month name follows the language', () => {
  use({ date: 'DD MMM YYYY' }, 'de');
  const text = dateText(dec13);
  assert.match(text, /^13 Dez/);
  assert.match(text, /2026$/);
});

test('dateText accepts a Date or a date string and treats bad input as empty', () => {
  use({ date: 'YYYY-MM-DD' });
  assert.equal(dateText(new Date(2026, 11, 13, 23, 59)), '2026-12-13');
  assert.equal(dateText('2026-12-13T12:00:00'), '2026-12-13');
  assert.equal(dateText(''), '');
  assert.equal(dateText('not a date'), '');
  assert.equal(dateText(new Date(NaN)), '');
});

test('timeText in 24 hour form', () => {
  use({ time: '24h' });
  assert.equal(timeText(dec13), '14:05');
  assert.equal(timeText(new Date(2026, 11, 13, 9, 5)), '09:05');
  assert.equal(timeText(new Date(2026, 11, 13, 0, 0)), '00:00');
});

test('timeText in 12 hour form', () => {
  use({ time: '12h' });
  assert.equal(timeText(dec13), '2:05 PM');
  assert.equal(timeText(new Date(2026, 11, 13, 9, 5)), '9:05 AM');
  assert.equal(timeText(new Date(2026, 11, 13, 0, 0)), '12:00 AM');
  assert.equal(timeText(new Date(2026, 11, 13, 12, 30)), '12:30 PM');
});

test('numberText uses the chosen decimal sign', () => {
  use({ decimal: 'comma' });
  assert.equal(numberText(1.5), '1,5');
  assert.equal(numberText(1.25, 2), '1,25');
  use({ decimal: 'point' });
  assert.equal(numberText(1.5), '1.5');
  assert.equal(numberText(1.25, 2), '1.25');
});

test('sizeText keeps bytes and KB whole and gives MB and above one decimal', () => {
  use({ decimal: 'comma' });
  assert.equal(sizeText(0), '0 B');
  assert.equal(sizeText(512), '512 B');
  assert.equal(sizeText(1023), '1023 B');
  assert.equal(sizeText(2048), '2 KB');
  assert.equal(sizeText(1.5 * 1024 ** 2), '1,5 MB');
  assert.equal(sizeText(1.5 * 1024 ** 3), '1,5 GB');
  assert.equal(sizeText(1024 ** 4 * 2), '2,0 TB');
  use({ decimal: 'point' });
  assert.equal(sizeText(1.5 * 1024 ** 3), '1.5 GB');
  assert.equal(sizeText(1024 ** 4 * 2), '2.0 TB');
  assert.equal(sizeText(2048), '2 KB');
});

test('firstWeekday maps sunday to 0 and monday to 1', () => {
  use({ weekStart: 'sunday' });
  assert.equal(firstWeekday(), 0);
  use({ weekStart: 'monday' });
  assert.equal(firstWeekday(), 1);
});

test('useFormats replaces the earlier formats', () => {
  use({ date: 'YYYY-MM-DD', time: '24h', decimal: 'point', weekStart: 'monday' });
  assert.equal(timeText(dec13), '14:05');
  use({ date: 'DD.MM.YYYY', time: '12h', decimal: 'comma', weekStart: 'sunday' });
  assert.equal(dateText(dec13), '13.12.2026');
  assert.equal(timeText(dec13), '2:05 PM');
  assert.equal(numberText(1.5), '1,5');
  assert.equal(firstWeekday(), 0);
});

test('a broken size shows a question mark', () => {
  assert.equal(sizeText(NaN), '?');
  assert.equal(sizeText(Infinity), '?');
});

test('the step from KB to MB is at 1024 KB and KB are rounded', () => {
  use({ decimal: 'point' });
  assert.equal(sizeText(1024 ** 2 - 1), '1024 KB');
  assert.equal(sizeText(1024 ** 2), '1.0 MB');
  assert.equal(sizeText(1536), '2 KB');
});

test('short dates without the year follow the chosen date pattern', () => {
  const cases: [string, string][] = [
    ['DD.MM.YYYY', '13.12.'],
    ['YYYY-MM-DD', '12-13'],
    ['MM/DD/YYYY', '12/13'],
    ['MM/D/YYYY', '12/13'],
    ['DD/MM/YYYY', '13/12'],
    ['DD-MM-YYYY', '13-12'],
    ['DD MMM YYYY', '13 Dec'],
    ['MMM D YYYY', 'Dec 13'],
  ];
  for (const [date, want] of cases) {
    use({ date });
    assert.equal(dayText(dec13), want, date);
  }
  use({ date: 'DD.MM.YYYY' }, 'de');
  assert.equal(dayText(dec13), '13.12.');
  assert.equal(dayText(''), '');
});

test('a short date with weekday uses the language for the weekday and the pattern for the day', () => {
  use({ date: 'DD.MM.YYYY' }, 'de');
  assert.match(weekdayText(dec13), /^So\.? 13\.12\.$/);
  use({ date: 'MMM D YYYY' });
  assert.equal(weekdayText(dec13), 'Sun Dec 13');
  assert.equal(weekdayText(''), '');
});
