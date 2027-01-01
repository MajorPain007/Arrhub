import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepPages, pageOf, startOf } from './frames.ts';

function store(start: Record<string, string> = {}) {
  const data = { ...start };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
}

test('the address names the settings or an app', () => {
  assert.deepEqual(pageOf('#/settings'), { page: 'settings' });
  assert.deepEqual(pageOf('#/app/sonarr-4k'), { page: 'app', id: 'sonarr-4k' });
  assert.deepEqual(pageOf('#/'), { page: 'app', id: '' });
  assert.deepEqual(pageOf('#/app/../x'), { page: 'app', id: '' });
});

test('a kept page comes back, other apps keep theirs', () => {
  const s = store();
  keepPages(s, [['sonarr', '/app/sonarr/series/abc?x=1#top']]);
  keepPages(s, [['radarr', '/app/radarr/calendar']]);
  assert.equal(startOf(s, 'sonarr'), '/app/sonarr/series/abc?x=1#top');
  assert.equal(startOf(s, 'radarr'), '/app/radarr/calendar');
  assert.equal(startOf(s, 'prowlarr'), '/app/prowlarr/');
});

test('a page outside the app or a broken store falls back to the start page', () => {
  const s = store();
  keepPages(s, [['sonarr', 'blank'], ['radarr', '/app/sonarr/series']]);
  assert.equal(startOf(s, 'sonarr'), '/app/sonarr/');
  assert.equal(startOf(s, 'radarr'), '/app/radarr/');
  assert.equal(startOf(store({ 'arrhub.pages': '{broken' }), 'sonarr'), '/app/sonarr/');
});
