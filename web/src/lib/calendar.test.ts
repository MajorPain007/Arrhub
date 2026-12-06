import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  byDay, calendarOptionsKey, calendarFilterKey, calendarOptions, calendarUrl, calendarViewKey, clockOf, collapseEpisodes, colorOf, dayKey,
  displayStatus, missingSearchCalls, monthGrid, rssSyncCalls, shownItems, stepAnchor, storedMonitoredOnly, storedView, timeRange, uiPrefs, visibleDays,
  type CalendarItem,
} from './calendar.ts';
import { command } from './wanted.ts';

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
  assert.equal(calendarUrl(monthGrid(2026, 10).flat().map((c) => c.day)), '/api/calendar?start=2026-10-25&end=2026-12-07');
  assert.equal(calendarUrl(monthGrid(2027, 1).flat().map((c) => c.day)), '/api/calendar?start=2027-01-31&end=2027-03-01');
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

const mk = (over: Partial<CalendarItem> = {}): CalendarItem => ({
  key: 'tv/1', instance: 'tv', type: 'sonarr', kind: 'episode', title: 'Show', episode: 'S01E01', episodeTitle: 'One',
  date: new Date(2026, 10, 20, 12).toISOString(), status: 'missing', seriesId: 5, id: 1, ...over,
});

const movieItem = (over: Partial<CalendarItem> = {}): CalendarItem => ({
  key: 'm/8/digital', instance: 'm', type: 'radarr', kind: 'digital', title: 'Film',
  date: new Date(2026, 10, 25, 0).toISOString(), status: 'missing', movieId: 8, id: 8, ...over,
});

test('a month grid can start on any weekday', () => {
  const sunday = monthGrid(2026, 10, 0);
  assert.equal(sunday.length, 5);
  assert.equal(sunday[0][0].day, '2026-11-01');
  assert.equal(sunday[0][0].inMonth, true);
  assert.equal(sunday[4][6].day, '2026-12-05');
  const saturday = monthGrid(2026, 10, 6);
  assert.equal(saturday[0][0].day, '2026-10-31');
  assert.equal(saturday[0][0].inMonth, false);
  assert.equal(saturday[0][1].day, '2026-11-01');
  assert.equal(saturday.at(-1)!.at(-1)!.day, '2026-12-04');
  assert.equal(monthGrid(2026, 10, 1)[0][0].day, '2026-10-26');
});

test('month and agenda show the whole month grid as flat days', () => {
  for (const view of ['month', 'agenda'] as const) {
    const days = visibleDays(view, new Date(2026, 10, 15), 1);
    assert.equal(days.length, 42);
    assert.equal(days[0], '2026-10-26');
    assert.equal(days[41], '2026-12-06');
  }
  const sunday = visibleDays('month', new Date(2026, 10, 15), 0);
  assert.equal(sunday.length, 35);
  assert.equal(sunday[0], '2026-11-01');
});

test('the week view starts on the first weekday of the setting', () => {
  const wed = new Date(2026, 10, 18);
  assert.deepEqual(visibleDays('week', wed, 1), ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']);
  assert.equal(visibleDays('week', wed, 0)[0], '2026-11-15');
  assert.equal(visibleDays('week', wed, 0)[6], '2026-11-21');
  assert.equal(visibleDays('week', wed, 6)[0], '2026-11-14');
  assert.equal(visibleDays('week', wed, 6)[6], '2026-11-20');
});

test('the week view keeps a Sunday or a week start day inside its own week', () => {
  const sun = new Date(2026, 10, 15);
  assert.equal(visibleDays('week', sun, 1)[0], '2026-11-09');
  assert.equal(visibleDays('week', sun, 1)[6], '2026-11-15');
  assert.equal(visibleDays('week', sun, 0)[0], '2026-11-15');
  assert.equal(visibleDays('week', new Date(2026, 10, 16), 1)[0], '2026-11-16');
});

test('the week view crosses month and year boundaries', () => {
  const days = visibleDays('week', new Date(2026, 11, 31), 1);
  assert.equal(days[0], '2026-12-28');
  assert.equal(days[6], '2027-01-03');
});

test('the forecast shows seven days from the anchor and the day view only the anchor', () => {
  assert.deepEqual(visibleDays('forecast', new Date(2026, 11, 29), 1), ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04']);
  assert.equal(visibleDays('forecast', new Date(2026, 10, 28), 0).at(-1), '2026-12-04');
  assert.deepEqual(visibleDays('day', new Date(2026, 10, 20, 23, 59), 1), ['2026-11-20']);
});

test('the calendar request for a single day covers one day on each side', () => {
  assert.equal(calendarUrl(['2026-11-20']), '/api/calendar?start=2026-11-19&end=2026-11-21');
  assert.equal(calendarUrl(['2026-12-31', '2027-01-01'], 'tv'), '/api/calendar?start=2026-12-30&end=2027-01-02&instance=tv');
  assert.equal(calendarUrl(['2026-11-20'], 'a b/c'), '/api/calendar?start=2026-11-19&end=2026-11-21&instance=a%20b%2Fc');
});

test('stepping moves months to the first of the month and weeks or days by their length', () => {
  const key = (d: Date) => dayKey(d);
  for (const view of ['month', 'agenda'] as const) {
    assert.equal(key(stepAnchor(view, new Date(2026, 10, 20), 1)), '2026-12-01');
    assert.equal(key(stepAnchor(view, new Date(2026, 11, 20), 1)), '2027-01-01');
    assert.equal(key(stepAnchor(view, new Date(2027, 0, 15), -1)), '2026-12-01');
    assert.equal(key(stepAnchor(view, new Date(2026, 0, 31), 1)), '2026-02-01');
    assert.equal(key(stepAnchor(view, new Date(2026, 2, 31), -1)), '2026-02-01');
    assert.equal(key(stepAnchor(view, new Date(2026, 10, 20), 14)), '2028-01-01');
  }
  for (const view of ['week', 'forecast'] as const) {
    assert.equal(key(stepAnchor(view, new Date(2026, 10, 20), 1)), '2026-11-27');
    assert.equal(key(stepAnchor(view, new Date(2026, 10, 20), -1)), '2026-11-13');
    assert.equal(key(stepAnchor(view, new Date(2026, 11, 28), 1)), '2027-01-04');
    assert.equal(key(stepAnchor(view, new Date(2026, 10, 20), 2)), '2026-12-04');
  }
  assert.equal(key(stepAnchor('day', new Date(2026, 11, 31), 1)), '2027-01-01');
  assert.equal(key(stepAnchor('day', new Date(2026, 2, 1), -1)), '2026-02-28');
  assert.equal(key(stepAnchor('day', new Date(2026, 10, 20), 3)), '2026-11-23');
});

test('stepping does not change the given date', () => {
  const a = new Date(2026, 10, 20);
  stepAnchor('month', a, 1);
  stepAnchor('week', a, 1);
  assert.equal(dayKey(a), '2026-11-20');
});

test('the clock in twelve hour format drops zero minutes', () => {
  const at = (h: number, m = 0) => new Date(2026, 10, 20, h, m);
  assert.equal(clockOf(at(2), true), '2am');
  assert.equal(clockOf(at(17, 30), true), '5:30pm');
  assert.equal(clockOf(at(12), true), '12pm');
  assert.equal(clockOf(at(0), true), '12am');
  assert.equal(clockOf(at(0, 5), true), '12:05am');
  assert.equal(clockOf(at(12, 15), true), '12:15pm');
  assert.equal(clockOf(at(11, 59), true), '11:59am');
  assert.equal(clockOf(at(13), true), '1pm');
  assert.equal(clockOf(at(23, 59), true), '11:59pm');
});

test('the clock in twenty-four hour format has two digits and always minutes', () => {
  const at = (h: number, m = 0) => new Date(2026, 10, 20, h, m);
  assert.equal(clockOf(at(2), false), '02:00');
  assert.equal(clockOf(at(17, 30), false), '17:30');
  assert.equal(clockOf(at(0), false), '00:00');
  assert.equal(clockOf(at(12), false), '12:00');
  assert.equal(clockOf(at(23, 59), false), '23:59');
});

test('the time range adds the runtime to the local start time', () => {
  const item = (h: number, m: number, runtime?: number) => mk({ date: new Date(2026, 10, 20, h, m).toISOString(), runtime });
  assert.equal(timeRange(item(2, 0, 24), true), '2am - 2:24am');
  assert.equal(timeRange(item(2, 0, 24), false), '02:00 - 02:24');
  assert.equal(timeRange(item(23, 30, 60), true), '11:30pm - 12:30am');
  assert.equal(timeRange(item(11, 50, 20), true), '11:50am - 12:10pm');
  assert.equal(timeRange(item(2, 0), true), '2am');
  assert.equal(timeRange(item(17, 30), false), '17:30');
});

test('a downloaded item stays downloaded', () => {
  const now = new Date(2026, 10, 20, 12, 10);
  assert.equal(displayStatus(mk({ status: 'downloaded', runtime: 30 }), false, now), 'downloaded');
  assert.equal(displayStatus(mk({ status: 'downloaded', runtime: 30 }), true, now), 'downloaded');
});

test('a running download shows as downloading for every other status', () => {
  const now = new Date(2026, 10, 25);
  for (const status of ['missing', 'upcoming', 'unmonitored'] as const) {
    assert.equal(displayStatus(mk({ status }), true, now), 'downloading');
  }
});

test('an episode is on air from its start until start plus runtime', () => {
  const item = mk({ status: 'upcoming', runtime: 30, date: new Date(2026, 10, 20, 12, 0).toISOString() });
  assert.equal(displayStatus(item, false, new Date(2026, 10, 20, 11, 59, 59)), 'unaired');
  assert.equal(displayStatus(item, false, new Date(2026, 10, 20, 12, 0)), 'onair');
  assert.equal(displayStatus(item, false, new Date(2026, 10, 20, 12, 29, 59)), 'onair');
  assert.equal(displayStatus(item, false, new Date(2026, 10, 20, 12, 30)), 'unaired');
  const missing = mk({ status: 'missing', runtime: 30, date: new Date(2026, 10, 20, 12, 0).toISOString() });
  assert.equal(displayStatus(missing, false, new Date(2026, 10, 20, 12, 10)), 'onair');
  assert.equal(displayStatus(missing, false, new Date(2026, 10, 20, 12, 30)), 'missing');
});

test('on air needs an episode with a runtime and a wanted status', () => {
  const now = new Date(2026, 10, 20, 12, 10);
  const date = new Date(2026, 10, 20, 12, 0).toISOString();
  assert.equal(displayStatus(mk({ status: 'upcoming', date }), false, now), 'unaired');
  assert.equal(displayStatus(movieItem({ status: 'upcoming', runtime: 30, date }), false, now), 'unaired');
  assert.equal(displayStatus(mk({ status: 'unmonitored', runtime: 30, date }), false, now), 'unmonitored');
});

test('other statuses pass through', () => {
  const now = new Date(2026, 10, 25);
  assert.equal(displayStatus(mk({ status: 'missing' }), false, now), 'missing');
  assert.equal(displayStatus(mk({ status: 'unmonitored' }), false, now), 'unmonitored');
  assert.equal(displayStatus(mk({ status: 'upcoming' }), false, now), 'unaired');
});

test('monitored only hides unmonitored items', () => {
  const items = [mk({ key: 'a', status: 'missing' }), mk({ key: 'b', status: 'unmonitored' }), mk({ key: 'c', status: 'downloaded' }), mk({ key: 'd', status: 'upcoming' })];
  assert.deepEqual(shownItems(items, true).map((i) => i.key), ['a', 'c', 'd']);
  assert.deepEqual(shownItems(items, false).map((i) => i.key), ['a', 'b', 'c', 'd']);
  assert.deepEqual(shownItems([], true), []);
});

test('episodes of one series on one day collapse into one item', () => {
  const day = (h: number) => new Date(2026, 10, 20, h).toISOString();
  const items = [
    mk({ key: 'tv/1', id: 1, episode: 'S01E01', date: day(9) }),
    mk({ key: 'tv/2', id: 2, episode: 'S01E02', episodeTitle: 'Two', date: day(10) }),
    mk({ key: 'tv/3', id: 3, episode: 'S01E03', episodeTitle: 'Three', date: day(21) }),
  ];
  const out = collapseEpisodes(items);
  assert.equal(out.length, 1);
  assert.equal(out[0].key, 'tv/1');
  assert.equal(out[0].id, 1);
  assert.equal(out[0].episode, '3 episodes');
  assert.equal(out[0].episodeTitle, undefined);
  assert.equal(out[0].title, 'Show');
});

test('collapsing keeps different series, instances, days and non-episodes apart', () => {
  const at = (d: number, h = 12) => new Date(2026, 10, d, h).toISOString();
  const items = [
    mk({ key: 'a', id: 1, date: at(20) }),
    mk({ key: 'b', id: 2, seriesId: 6, date: at(20) }),
    mk({ key: 'c', id: 3, instance: 'other', date: at(20) }),
    mk({ key: 'd', id: 4, date: at(21) }),
    movieItem({ key: 'e', seriesId: 5, date: at(20) }),
    movieItem({ key: 'f', id: 9, seriesId: 5, date: at(20) }),
  ];
  const out = collapseEpisodes(items);
  assert.deepEqual(out.map((i) => i.key), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(out, items);
});

test('collapsing keeps the position of the first episode and the order of the rest', () => {
  const at = (h: number) => new Date(2026, 10, 20, h).toISOString();
  const out = collapseEpisodes([
    mk({ key: 'a1', id: 1, date: at(8) }),
    mk({ key: 'b1', id: 2, seriesId: 6, date: at(9) }),
    movieItem({ key: 'm', date: at(10) }),
    mk({ key: 'a2', id: 3, date: at(11) }),
  ]);
  assert.deepEqual(out.map((i) => i.key), ['a1', 'b1', 'm']);
  assert.equal(out[0].episode, '2 episodes');
  assert.equal(out[1].episode, 'S01E01');
});

test('a collapsed group is missing when any episode is missing, else it takes the first status', () => {
  const at = (h: number) => new Date(2026, 10, 20, h).toISOString();
  const group = (...statuses: CalendarItem['status'][]) =>
    collapseEpisodes(statuses.map((status, i) => mk({ key: `k${i}`, id: i, status, date: at(8 + i) })))[0].status;
  assert.equal(group('downloaded', 'missing'), 'missing');
  assert.equal(group('upcoming', 'downloaded', 'missing'), 'missing');
  assert.equal(group('downloaded', 'upcoming'), 'downloaded');
  assert.equal(group('upcoming', 'unmonitored'), 'upcoming');
  assert.equal(group('unmonitored', 'downloaded'), 'unmonitored');
});

test('a single episode is not changed by collapsing', () => {
  const one = mk();
  assert.deepEqual(collapseEpisodes([one]), [one]);
  assert.deepEqual(collapseEpisodes([]), []);
});

test('missing episodes of one Sonarr instance become one search call', () => {
  const calls = missingSearchCalls([
    mk({ key: 'a', id: 11, status: 'missing' }),
    mk({ key: 'b', id: 12, status: 'downloaded' }),
    mk({ key: 'c', id: 13, status: 'missing' }),
    mk({ key: 'd', id: 14, status: 'upcoming' }),
    mk({ key: 'e', id: 15, status: 'unmonitored' }),
  ]);
  assert.deepEqual(calls, [command('tv', { name: 'EpisodeSearch', episodeIds: [11, 13] })]);
});

test('missing movies are searched once each by movie id', () => {
  const calls = missingSearchCalls([
    movieItem({ key: 'm/8/cinema', kind: 'cinema', movieId: 8, id: 8 }),
    movieItem({ key: 'm/8/digital', movieId: 8, id: 8 }),
    movieItem({ key: 'm/9/digital', movieId: 9, id: 9 }),
    movieItem({ key: 'm/10/digital', movieId: 10, id: 10, status: 'downloaded' }),
  ]);
  assert.deepEqual(calls, [command('m', { name: 'MoviesSearch', movieIds: [8, 9] })]);
});

test('every instance gets at most one call in the order of first appearance', () => {
  const calls = missingSearchCalls([
    movieItem({ key: 'm1', instance: 'movies', movieId: 3, id: 3 }),
    mk({ key: 'a', instance: 'anime', id: 1 }),
    mk({ key: 'b', instance: 'tv', id: 2 }),
    mk({ key: 'c', instance: 'anime', id: 3 }),
    movieItem({ key: 'm2', instance: 'movies', movieId: 4, id: 4 }),
  ]);
  assert.deepEqual(calls, [
    command('movies', { name: 'MoviesSearch', movieIds: [3, 4] }),
    command('anime', { name: 'EpisodeSearch', episodeIds: [1, 3] }),
    command('tv', { name: 'EpisodeSearch', episodeIds: [2] }),
  ]);
});

test('no missing items give no calls', () => {
  assert.deepEqual(missingSearchCalls([]), []);
  assert.deepEqual(missingSearchCalls([mk({ status: 'downloaded' }), mk({ status: 'upcoming' })]), []);
  assert.deepEqual(missingSearchCalls([mk({ status: 'missing' })]), [command('tv', { name: 'EpisodeSearch', episodeIds: [1] })]);
});

test('an RSS sync is sent to every instance', () => {
  assert.deepEqual(rssSyncCalls(['tv', 'movies']), [command('tv', { name: 'RssSync' }), command('movies', { name: 'RssSync' })]);
  assert.deepEqual(rssSyncCalls([]), []);
});

test('the interface settings come from the app config', () => {
  assert.deepEqual(uiPrefs({ firstDayOfWeek: 1, timeFormat: 'HH:mm' }), { firstDay: 1, hour12: false });
  assert.deepEqual(uiPrefs({ firstDayOfWeek: 6, timeFormat: 'h(:mm)a' }), { firstDay: 6, hour12: true });
  assert.deepEqual(uiPrefs({ firstDayOfWeek: 0, timeFormat: 'hh:mm' }), { firstDay: 0, hour12: true });
  assert.deepEqual(uiPrefs({}), { firstDay: 0, hour12: true });
  assert.deepEqual(uiPrefs(null), { firstDay: 0, hour12: true });
  assert.deepEqual(uiPrefs({ timeFormat: 'HH:mm' }), { firstDay: 0, hour12: false });
});

test('the storage keys are fixed', () => {
  assert.equal(calendarOptionsKey, 'arrhub.calendar.options');
  assert.equal(calendarViewKey, 'arrhub.calendar.view');
  assert.equal(calendarFilterKey, 'arrhub.calendar.filter');
});

test('calendar options default and take only boolean overrides', () => {
  const defaults = { collapse: false, info: true, finale: true, special: true, cutoff: true, color: false };
  assert.deepEqual(calendarOptions(null), defaults);
  assert.deepEqual(calendarOptions(''), defaults);
  assert.deepEqual(calendarOptions('not json'), defaults);
  assert.deepEqual(calendarOptions('null'), defaults);
  assert.deepEqual(calendarOptions('[]'), defaults);
  assert.deepEqual(calendarOptions('{"collapse":true,"info":false}'), { ...defaults, collapse: true, info: false });
  assert.deepEqual(calendarOptions('{"color":true,"cutoff":false,"finale":false,"special":false}'), { collapse: false, info: true, finale: false, special: false, cutoff: false, color: true });
  assert.deepEqual(calendarOptions('{"collapse":"yes","info":0,"color":1,"finale":null,"extra":true}'), defaults);
});

test('the stored view defaults to month', () => {
  assert.equal(storedView(null), 'month');
  assert.equal(storedView(''), 'month');
  assert.equal(storedView('year'), 'month');
  for (const v of ['month', 'week', 'forecast', 'day', 'agenda'] as const) assert.equal(storedView(v), v);
});

test('the monitored filter defaults to on and is off only for false', () => {
  assert.equal(storedMonitoredOnly(null), true);
  assert.equal(storedMonitoredOnly(''), true);
  assert.equal(storedMonitoredOnly('true'), true);
  assert.equal(storedMonitoredOnly('garbage'), true);
  assert.equal(storedMonitoredOnly('false'), false);
});
