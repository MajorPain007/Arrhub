import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ambientFor, backdrops } from './ambient.ts';
import { coverUrl } from './detail.ts';
import type { Instance } from './instances.ts';
import type { Latest } from './overview.ts';
import type { Route } from './router.ts';

const inst = (id: string, type: string): Instance => ({ id, type, name: id, short: id, url: 'http://x', source: 'file', locked: false, hideCalendar: false, hideDashboard: false });
const instances = [inst('sonarr', 'sonarr'), inst('radarr', 'radarr')];
const latest: Latest[] = [
  { instance: 'radarr', type: 'radarr', id: 11, title: 'M1', added: '2026-11-05' },
  { instance: 'sonarr', type: 'sonarr', id: 21, title: 'S1', added: '2026-11-04' },
  { instance: 'sonarr', type: 'sonarr', id: 22, title: 'S2', added: '2026-11-03' },
];
const fan = (i: string, id: number) => coverUrl(i, id, 'fanart-1280.jpg');

test('settings and system of an app pick by rand among its own latest', () => {
  for (const area of ['settings', 'system'] as const) {
    const route: Route = { page: 'app', id: 'sonarr', area };
    assert.deepEqual(ambientFor(route, instances, latest, 0), { src: fan('sonarr', 21), tint: 'sonarr' }, area);
    assert.deepEqual(ambientFor(route, instances, latest, 0.99), { src: fan('sonarr', 22), tint: 'sonarr' }, area);
  }
});

test('settings sub pages behave the same', () => {
  const route: Route = { page: 'app', id: 'sonarr', area: 'settings', sub: 'naming' };
  assert.equal(ambientFor(route, instances, latest, 0).src, fan('sonarr', 21));
});

test('settings and system without own entries keep the tint and show a bundled picture', () => {
  for (const area of ['settings', 'system'] as const) {
    assert.deepEqual(ambientFor({ page: 'app', id: 'sonarr', area }, instances, [], 0), { src: backdrops[0], tint: 'sonarr' }, area);
  }
});

test('settings of an app never show another instance', () => {
  assert.deepEqual(ambientFor({ page: 'app', id: 'sonarr', area: 'settings' }, instances, latest.filter((l) => l.instance === 'radarr'), 0), { src: backdrops[0], tint: 'sonarr' });
});

test('own pages start at a random fanart of any visible instance with empty tint, bundled pictures without any', () => {
  for (const page of ['instances', 'settings', 'diagnostics', 'api'] as const) {
    assert.deepEqual(ambientFor({ page } as Route, instances, latest, 0), { src: fan('radarr', 11), tint: '' }, page);
    assert.deepEqual(ambientFor({ page } as Route, instances, latest, 0.99), { src: fan('sonarr', 22), tint: '' }, page);
    assert.deepEqual(ambientFor({ page } as Route, null, latest, 0), { src: '', tint: '' }, page);
    assert.deepEqual(ambientFor({ page } as Route, instances, [], 0), { src: backdrops[0], tint: '' }, page);
  }
});

test('notfound stays without a picture', () => {
  assert.deepEqual(ambientFor({ page: 'notfound' }, instances, latest, 0), { src: '', tint: '' });
});

test('a detail page is unchanged', () => {
  assert.deepEqual(ambientFor({ page: 'app', id: 'sonarr', area: 'library', item: 99 }, instances, latest, 0.5), { src: fan('sonarr', 99), tint: 'sonarr' });
});
