import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ambientFor } from './ambient.ts';
import { coverUrl } from './detail.ts';
import type { Instance } from './instances.ts';
import type { Latest } from './overview.ts';
import type { Route } from './router.ts';

const inst = (id: string, type: string): Instance => ({ id, type, name: id, short: id, url: 'http://x', source: 'file', locked: false });
const instances = [inst('sonarr', 'sonarr'), inst('radarr', 'radarr'), inst('sab', 'sabnzbd')];
const latest: Latest[] = [
  { instance: 'radarr', type: 'radarr', id: 11, title: 'M1', added: '2026-11-05' },
  { instance: 'sonarr', type: 'sonarr', id: 21, title: 'S1', added: '2026-11-04' },
  { instance: 'sonarr', type: 'sonarr', id: 22, title: 'S2', added: '2026-11-03' },
  { instance: 'sonarr', type: 'sonarr', id: 23, title: 'S3', added: '2026-11-02' },
  { instance: 'radarr', type: 'radarr', id: 12, title: 'M2', added: '2026-11-01' },
];
const fan = (i: string, id: number) => coverUrl(i, id, 'fanart-1280.jpg');
const plain = { src: '', tint: '' };

test('overview, activity, calendar and logs show the newest fanart', () => {
  for (const page of ['overview', 'activity', 'calendar', 'logs'] as const) {
    assert.deepEqual(ambientFor({ page } as Route, instances, latest, 0.7), { src: fan('radarr', 11), tint: '' }, page);
  }
});

test('those pages stay empty without latest', () => {
  for (const page of ['overview', 'activity', 'calendar', 'logs'] as const) {
    assert.deepEqual(ambientFor({ page } as Route, instances, [], 0), plain, page);
  }
});

test('overview does not depend on the instances being loaded', () => {
  assert.deepEqual(ambientFor({ page: 'overview' }, null, latest, 0), { src: fan('radarr', 11), tint: '' });
});

test('instances, settings, diagnostics and api show the newest fanart without tint, notfound has no picture', () => {
  for (const page of ['instances', 'settings', 'diagnostics', 'api'] as const) {
    assert.deepEqual(ambientFor({ page } as Route, instances, latest, 0.5), { src: fan('radarr', 11), tint: '' }, page);
  }
  assert.deepEqual(ambientFor({ page: 'notfound' }, instances, latest, 0.5), plain);
});

test('an unknown instance has no picture and no tint', () => {
  assert.deepEqual(ambientFor({ page: 'app', id: 'ghost' }, instances, latest, 0), plain);
  assert.deepEqual(ambientFor({ page: 'app', id: 'sonarr' }, null, latest, 0), plain);
  assert.deepEqual(ambientFor({ page: 'app', id: 'sonarr', area: 'library', item: 21 }, null, latest, 0), plain);
});

test('a detail page shows exactly that title in the tint of its instance', () => {
  assert.deepEqual(ambientFor({ page: 'app', id: 'sonarr', area: 'library', item: 99 }, instances, latest, 0.9), { src: fan('sonarr', 99), tint: 'sonarr' });
  assert.deepEqual(ambientFor({ page: 'app', id: 'radarr', area: 'library', item: 5 }, instances, [], 0), { src: fan('radarr', 5), tint: 'radarr' });
});

test('settings and system pages of an instance pick among its own latest and carry the tint', () => {
  assert.deepEqual(ambientFor({ page: 'app', id: 'sonarr', area: 'settings' }, instances, latest, 0), { src: fan('sonarr', 21), tint: 'sonarr' });
  assert.deepEqual(ambientFor({ page: 'app', id: 'radarr', area: 'system' }, instances, latest, 0.9), { src: fan('radarr', 12), tint: 'radarr' });
  assert.deepEqual(ambientFor({ page: 'app', id: 'sab', area: 'system' }, instances, latest, 0), { src: '', tint: 'sabnzbd' });
});

test('other pages pick among the latest of their own instance by rand', () => {
  const route: Route = { page: 'app', id: 'sonarr', area: 'library' };
  assert.deepEqual(ambientFor(route, instances, latest, 0), { src: fan('sonarr', 21), tint: 'sonarr' });
  assert.equal(ambientFor(route, instances, latest, 0.34).src, fan('sonarr', 22));
  assert.equal(ambientFor(route, instances, latest, 0.67).src, fan('sonarr', 23));
});

test('rand just below 1 picks the last candidate and never runs past the list', () => {
  const route: Route = { page: 'app', id: 'sonarr', area: 'library' };
  assert.equal(ambientFor(route, instances, latest, 0.9999999).src, fan('sonarr', 23));
  assert.equal(ambientFor({ page: 'app', id: 'radarr', area: 'calendar' }, instances, latest, 0.9999999).src, fan('radarr', 12));
  assert.equal(ambientFor(route, instances, latest, 1).src, fan('sonarr', 23));
});

test('a single candidate is always picked', () => {
  const one = latest.filter((l) => l.id !== 12);
  for (const r of [0, 0.5, 0.9999]) assert.equal(ambientFor({ page: 'app', id: 'radarr', area: 'library' }, instances, one, r).src, fan('radarr', 11));
});

test('the pages of an app without latest entries have no picture but keep the tint', () => {
  assert.deepEqual(ambientFor({ page: 'app', id: 'sab' }, instances, latest, 0.5), { src: '', tint: 'sabnzbd' });
  assert.deepEqual(ambientFor({ page: 'app', id: 'sab', area: 'activity' }, instances, latest, 0), { src: '', tint: 'sabnzbd' });
  assert.deepEqual(ambientFor({ page: 'app', id: 'sonarr', area: 'library' }, instances, [], 0), { src: '', tint: 'sonarr' });
});

test('the picture never shows data of another instance', () => {
  const onlyRadarr = latest.filter((l) => l.instance === 'radarr');
  for (const r of [0, 0.3, 0.99]) {
    const out = ambientFor({ page: 'app', id: 'sonarr', area: 'library' }, instances, onlyRadarr, r);
    assert.deepEqual(out, { src: '', tint: 'sonarr' });
  }
  for (const r of [0, 0.5, 0.99]) {
    const src = ambientFor({ page: 'app', id: 'radarr', area: 'wanted' }, instances, latest, r).src;
    assert.match(src, /^[/]api[/]i[/]radarr[/]/);
  }
});

test('the first latest entry of another instance is skipped for the app pages', () => {
  assert.equal(ambientFor({ page: 'app', id: 'sonarr', area: 'library' }, instances, latest, 0).src, fan('sonarr', 21));
});

test('latestOf keeps the newest of all first and adds each instance own titles once', async () => {
  const { latestOf } = await import('./ambient.ts');
  const l = (instance: string, id: number) => ({ instance, type: 'sonarr', id, title: 'T', added: '' });
  const inst = (id: string, latest: ReturnType<typeof l>[]) => ({ id, latest });
  const o = { latest: [l('a', 1), l('b', 2)], instances: [inst('a', [l('a', 1), l('a', 3)]), inst('b', [l('b', 2)]), inst('c', [])], totals: {} } as never;
  assert.deepEqual(latestOf(o).map((x: { instance: string; id: number }) => `${x.instance}${x.id}`), ['a1', 'b2', 'a3']);
});
