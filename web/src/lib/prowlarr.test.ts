import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageOf } from './apps.ts';
import { useLang } from './i18n.ts';
import { appMenu, isActive, place } from './menu.ts';
import { indexerFacts } from './prowlarr.ts';
import type { Provider } from './providers.ts';
import { parseHash } from './router.ts';

const indexer = (over: Partial<Provider> = {}): Provider => ({ id: 7, name: 'Mock', implementation: 'Newznab', implementationName: 'Newznab', fields: [], enable: true, protocol: 'usenet', priority: 25, appProfileId: 1, tags: [2], ...over });

const lists = { statuses: [], profiles: [{ id: 1, name: 'Standard' }], tags: [{ id: 2, label: 'anime' }, { id: 3, label: 'kids' }] };

const now = Date.parse('2026-12-14T10:00:00Z');

test('the Prowlarr menu starts with the indexers and the start page shows them', () => {
  assert.equal(appMenu('prowlarr')[0].label, 'Indexers');
  assert.equal(appMenu('prowlarr')[0].area, 'indexer');
  assert.equal(appMenu('prowlarr').at(-1)?.label, 'System');
  assert.equal(pageOf('prowlarr', { page: 'app', id: 'p' }), 'indexers');
  assert.equal(pageOf('prowlarr', parseHash('#/app/p/indexer') as { page: 'app'; id: string }), 'indexers');
  for (const type of ['sonarr', 'radarr', 'sabnzbd']) assert.equal(pageOf(type, { page: 'app', id: 'x', area: 'indexer' }), null, type);
  const at = place('prowlarr', parseHash('#/app/p'));
  assert.deepEqual(appMenu('prowlarr').filter((m) => isActive(m, at)).map((m) => m.label), ['Indexers']);
});

test('a row shows status, protocol, priority, app profile and tags', () => {
  const f = indexerFacts(indexer(), lists, now);
  assert.deepEqual(f.state, { label: 'Enabled', tone: 'ok' });
  assert.equal(f.protocol, 'Usenet');
  assert.equal(f.priority, 25);
  assert.equal(f.profile, 'Standard');
  assert.deepEqual(f.tags, ['anime']);
  assert.equal(indexerFacts(indexer({ protocol: 'torrent', tags: [3, 9], appProfileId: 4 }), lists, now).protocol, 'Torrent');
  assert.deepEqual(indexerFacts(indexer({ tags: [3, 9] }), lists, now).tags, ['kids', '9']);
  assert.equal(indexerFacts(indexer({ appProfileId: 4 }), lists, now).profile, '4');
});

test('a disabled indexer is disabled, one switched off for failures shows until when', () => {
  assert.deepEqual(indexerFacts(indexer({ enable: false }), lists, now).state, { label: 'Disabled', tone: 'dim' });
  const statuses = [{ indexerId: 7, disabledTill: '2026-12-14T12:30:00Z' }, { indexerId: 8, disabledTill: '2026-12-14T13:00:00Z' }];
  const off = indexerFacts(indexer(), { ...lists, statuses }, now).state;
  assert.equal(off.tone, 'err');
  assert.match(off.label, /^Disabled until .*2026/);
  assert.deepEqual(indexerFacts(indexer(), { ...lists, statuses: [{ indexerId: 7, disabledTill: '2026-12-14T09:00:00Z' }] }, now).state, { label: 'Enabled', tone: 'ok' });
  assert.deepEqual(indexerFacts(indexer({ id: 8, enable: false }), { ...lists, statuses }, now).state.tone, 'dim');
});

test('the indexer texts exist in German', () => {
  useLang('de');
  try {
    assert.equal(appMenu('prowlarr')[0].label, 'Indexer');
    assert.equal(indexerFacts(indexer({ enable: false }), lists, now).state.label, 'Deaktiviert');
    assert.match(indexerFacts(indexer(), { ...lists, statuses: [{ indexerId: 7, disabledTill: '2026-12-14T12:30:00Z' }] }, now).state.label, /^Deaktiviert bis /);
  } finally {
    useLang('en');
  }
});
