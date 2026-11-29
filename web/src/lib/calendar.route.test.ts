import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarRoute, type CalendarItem } from './calendar.ts';
import { hrefFor, parseHash, type Route } from './router.ts';

const ep: CalendarItem = { key: 'k1', instance: 'sonarr-hd', type: 'sonarr', kind: 'episode', title: 'Show', date: '2026-11-05', status: 'upcoming', seriesId: 12, id: 345 };
const mv: CalendarItem = { key: 'k2', instance: 'radarr', type: 'radarr', kind: 'cinema', title: 'Movie', date: '2026-11-05', status: 'missing', movieId: 7, id: 7 };

test('an episode links to its series with the episode id', () => {
  assert.deepEqual(calendarRoute(ep), { page: 'app', id: 'sonarr-hd', area: 'library', item: 12, episode: 345 });
});

test('a movie links to its detail page without episode', () => {
  const r = calendarRoute(mv);
  assert.deepEqual(r, { page: 'app', id: 'radarr', area: 'library', item: 7 });
  assert.ok(!('episode' in r));
});

test('hrefFor of both calendar routes', () => {
  assert.equal(hrefFor(calendarRoute(ep)), '#/app/sonarr-hd/library/12?episode=345');
  assert.equal(hrefFor(calendarRoute(mv)), '#/app/radarr/library/7');
});

test('hrefFor and parseHash round trip with episode', () => {
  const r: Route = { page: 'app', id: 'sonarr', area: 'library', item: 12, episode: 345 };
  assert.equal(hrefFor(r), '#/app/sonarr/library/12?episode=345');
  assert.deepEqual(parseHash('#/app/sonarr/library/12?episode=345'), r);
  assert.deepEqual(parseHash(hrefFor(calendarRoute(ep))), calendarRoute(ep));
  assert.deepEqual(parseHash(hrefFor(calendarRoute(mv))), calendarRoute(mv));
});

test('invalid episode values are not found', () => {
  for (const q of ['episode=0', 'episode=abc', 'episode=-1', 'episode=', 'episode=1.5', 'episode=1&x=2', 'episode=1&episode=2', 'x=2', 'episode=1&episode=1']) {
    assert.deepEqual(parseHash(`#/app/sonarr/library/12?${q}`), { page: 'notfound' }, q);
  }
});

test('episode without a detail item or in other areas is not found', () => {
  for (const h of ['#/app/sonarr/library?episode=3', '#/app/sonarr?episode=3', '#/app/sonarr/library/add?episode=3', '#/app/sonarr/wanted/cutoff?episode=3', '#/app/sonarr/wanted?episode=3', '#/app/sonarr/activity/history?episode=3', '#/app/sonarr/calendar?episode=3', '#/app/sonarr/settings?episode=3']) {
    assert.deepEqual(parseHash(h), { page: 'notfound' }, h);
  }
});

test('existing behaviour stays', () => {
  assert.deepEqual(parseHash('#/app/sonarr/library/add?q=foo'), { page: 'app', id: 'sonarr', area: 'library', sub: 'add', term: 'foo' });
  assert.deepEqual(parseHash('#/app/sonarr/library/12'), { page: 'app', id: 'sonarr', area: 'library', item: 12 });
});
