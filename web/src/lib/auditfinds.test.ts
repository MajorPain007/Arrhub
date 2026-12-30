import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fieldText, type QueueItem } from './activity.ts';
import { blocklistDetails } from './blocklist.ts';
import { byDay, dayKey, dayOf, type CalendarItem } from './calendar.ts';
import { statusText } from './facts.ts';
import { useLang } from './i18n.ts';
import { icsOf } from './ics.ts';
import { upcoming } from './overview.ts';
import { filterKey, newFilter } from './sabrss.ts';
import { germanApps } from '../lang/apps.sample.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const film = (date: string): CalendarItem => ({ key: `f${date}`, instance: 'r', type: 'radarr', kind: 'digital', title: 'Film', date, status: 'upcoming', id: 1 }) as CalendarItem;

test('a film date is a plain day in every time zone and today still counts as coming up', () => {
  const zone = process.env.TZ;
  try {
    for (const tz of ['America/New_York', 'Europe/Berlin', 'Pacific/Auckland']) {
      process.env.TZ = tz;
      const now = new Date(2026, 11, 24, 18, 0);
      const items = [film('2026-12-23T00:00:00Z'), film('2026-12-24T00:00:00Z'), film('2026-12-31T00:00:00Z')];
      assert.equal(dayKey(now), '2026-12-24', tz);
      assert.equal(dayOf(items[1]), '2026-12-24', tz);
      assert.deepEqual([...byDay(items).keys()], ['2026-12-23', '2026-12-24', '2026-12-31'], tz);
      assert.deepEqual(upcoming(items, now, 6).map((i) => i.date.slice(0, 10)), ['2026-12-24', '2026-12-31'], tz);
    }
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test('long calendar lines are folded at 75 bytes and never inside a character', () => {
  const title = `${'🎬ä'.repeat(60)} end`;
  const out = icsOf([{ ...film('2026-12-24T00:00:00Z'), title }], new Date());
  for (const line of out.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.ok(out.replaceAll('\r\n ', '').includes(title));
  assert.doesNotMatch(out, /\uFFFD/);
});

test('the states of SABnzbd are translated, unknown ones stay as they are', () => {
  assert.equal(statusText('Paused'), 'Paused');
  useLang('de', germanApps);
  try {
    assert.equal(statusText('Idle'), 'Leerlauf');
    assert.equal(statusText('Extracting'), 'Wird entpackt');
    assert.equal(statusText('SomethingNew'), 'SomethingNew');
    assert.equal(fieldText({ status: 'x', sab: { status: 'Paused' } } as unknown as QueueItem, 'status'), 'Pausiert');
  } finally {
    useLang('en');
  }
});

test('dates in the queue and the blocklist use the chosen format', () => {
  assert.notEqual(fieldText({ added: '2026-11-21T12:00:00Z' } as QueueItem, 'added'), '2026-11-21');
  assert.ok(blocklistDetails({ date: '2026-12-20T12:30:00Z' } as never).every((d) => !d.value.includes('T12:30')));
});

test('a changed RSS filter differs from the saved one, its position does not matter', () => {
  const f = { ...newFilter(), text: 'a', order: 1 };
  assert.equal(filterKey(f), filterKey({ ...f, order: 4 } as typeof f));
  assert.notEqual(filterKey(f), filterKey({ ...f, text: 'b' }));
});

test('an empty last page goes back to one that exists and a signed out browser shows no searches', () => {
  assert.match(read('pages/Wanted.svelte'), /page = Math\.min\(page, wantedPageCount\(fresh\)\)/);
  assert.match(read('pages/ActivityHistory.svelte'), /page = Math\.min\(page, historyPages\(h\)\)/);
  assert.match(read('App.svelte'), /else closeSearches\(\);/);
  assert.match(read('App.svelte'), /<Shell[^\n]*\n  <EpisodePopup \/>\n  <SearchDialog \/>\n  <SearchPills \/>\n\{\/if\}/);
});
