import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateText, dateTimeText, defaultFormats, firstWeekday, longDateText, numberText, shortDateText, sizeText, timeText, useFormats, weekdayText, type Formats } from './format.ts';
import { useLang } from './i18n.ts';

const dec13 = new Date(2026, 11, 13, 14, 5);
const use = (patch: Partial<Formats> = {}) => useFormats({ ...defaultFormats, showRelativeDates: false, ...patch });

test('dates follow every short pattern the apps offer', () => {
  const march5 = new Date(2026, 2, 5);
  const cases: [string, string][] = [['MMM D YYYY', 'Mar 5 2026'], ['DD MMM YYYY', '05 Mar 2026'], ['MM/D/YYYY', '03/5/2026'], ['MM/DD/YYYY', '03/05/2026'], ['DD/MM/YYYY', '05/03/2026'], ['YYYY-MM-DD', '2026-03-05'], ['DD.MM.YYYY', '05.03.2026']];
  for (const [shortDateFormat, want] of cases) {
    use({ shortDateFormat });
    assert.equal(shortDateText(march5), want);
  }
});

test('long dates and weekdays use the language for the names', () => {
  use({ longDateFormat: 'dddd, D MMMM YYYY', calendarWeekColumnHeader: 'ddd DD/MM' });
  assert.equal(longDateText(dec13), 'Sunday, 13 December 2026');
  assert.equal(weekdayText(dec13), 'Sun 13/12');
  useLang('de');
  try {
    assert.equal(longDateText(dec13), 'Sonntag, 13 Dezember 2026');
    assert.equal(weekdayText(dec13), 'So 13/12');
  } finally {
    useLang('en');
  }
});

test('dateText shows the short date without relative dates, bad input is empty', () => {
  use({ shortDateFormat: 'YYYY-MM-DD' });
  assert.equal(dateText(new Date()), shortDateText(new Date()));
  assert.equal(dateText('2026-12-13T12:00:00'), '2026-12-13');
  for (const bad of ['', 'not a date', new Date(NaN)]) assert.equal(dateText(bad), '');
});

test('relative dates show the time today, a name up to six days ahead and the date otherwise', () => {
  use({ showRelativeDates: true, timeFormat: 'HH:mm' });
  const away = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(14, 5, 0, 0);
    return d;
  };
  assert.equal(dateText(away(0)), '14:05');
  assert.equal(dateText(away(-1)), 'Yesterday');
  assert.equal(dateText(away(1)), 'Tomorrow');
  assert.equal(dateText(away(6)), away(6).toLocaleDateString('en', { weekday: 'long' }));
  assert.equal(dateText(away(7)), shortDateText(away(7)));
  assert.equal(dateText(away(-2)), shortDateText(away(-2)));
});

test('timeText in both clocks of the apps', () => {
  const at = (h: number, m: number) => timeText(new Date(2026, 11, 13, h, m));
  use({ timeFormat: 'HH:mm' });
  assert.deepEqual([at(14, 5), at(9, 5), at(0, 0)], ['14:05', '09:05', '00:00']);
  use({ timeFormat: 'h(:mm)a' });
  assert.deepEqual([at(14, 5), at(9, 0), at(0, 0), at(12, 30)], ['2:05pm', '9am', '12am', '12:30pm']);
});

test('dateTimeText joins date and time', () => {
  use({ shortDateFormat: 'DD.MM.YYYY', timeFormat: 'HH:mm' });
  assert.equal(dateTimeText(dec13), '13.12.2026 14:05');
  assert.equal(dateTimeText(''), '');
});

test('the week starts on the day set in the app', () => {
  use({ firstDayOfWeek: 1 });
  assert.equal(firstWeekday(), 1);
  use();
  assert.equal(firstWeekday(), 0);
});

test('numbers and sizes read like in the apps', () => {
  assert.equal(numberText(1.5), '1.5');
  assert.equal(numberText(1.25, 2), '1.25');
  const cases: [number, string][] = [[0, '0 B'], [1023, '1023 B'], [2048, '2 KiB'], [1.5 * 1024 ** 2, '1.5 MiB'], [1.5 * 1024 ** 3, '1.5 GiB'], [2 * 1024 ** 4, '2 TiB'], [NaN, '?'], [Infinity, '?']];
  for (const [bytes, want] of cases) assert.equal(sizeText(bytes), want);
});
