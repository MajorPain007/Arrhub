import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageOf } from './apps.ts';
import { t, useLang } from './i18n.ts';
import { appMenu, isActive, place } from './menu.ts';
import { indexerFacts, languageText, languagesOf, newIndexer, pickDefinitions, privacyText } from './prowlarr.ts';
import { areaBase, bulkDeleteCall, bulkEditCall, manageChange, manageFlagsOf, type Provider } from './providers.ts';
import { parseHash } from './router.ts';

const indexer = (over: Partial<Provider> = {}): Provider => ({ id: 7, name: 'Mock', implementation: 'Newznab', implementationName: 'Newznab', fields: [], enable: true, protocol: 'usenet', priority: 25, appProfileId: 1, tags: [2], ...over });

const lists = { statuses: [], profiles: [{ id: 1, name: 'Standard' }], tags: [{ id: 2, label: 'anime' }, { id: 3, label: 'kids' }] };

const now = Date.parse('2026-12-14T10:00:00Z');

test('the Prowlarr menu starts with the indexers and the start page shows them', () => {
  assert.equal(appMenu('prowlarr')[0].label, 'Indexers');
  assert.equal(appMenu('prowlarr')[0].area, 'indexers');
  assert.equal(appMenu('prowlarr').at(-1)?.label, 'System');
  assert.equal(pageOf('prowlarr', { page: 'app', id: 'p' }), 'indexers');
  assert.equal(pageOf('prowlarr', parseHash('#/app/p/indexers') as { page: 'app'; id: string }), 'indexers');
  for (const type of ['sonarr', 'radarr', 'sabnzbd']) assert.equal(pageOf(type, { page: 'app', id: 'x', area: 'indexers' }), null, type);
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

const definition = (name: string, protocol: string, language: string, privacy: string): Provider => ({ name, implementation: 'Cardigann', implementationName: name, fields: [], protocol, language, privacy });

const definitions = [definition('AlphaRatio', 'torrent', 'en-US', 'private'), definition('Generic Newznab', 'usenet', 'en-US', 'private'), definition('1337x', 'torrent', 'en-US', 'public'), definition('Anidub', 'torrent', 'ru-RU', 'semiPrivate'), definition('German Alpha', 'torrent', 'de-DE', 'public')];

const names = (list: Provider[]) => list.map((d) => d.name);

test('the definitions are found by name and narrowed by protocol, language and privacy', () => {
  const all = { term: '', protocol: '', language: '', privacy: '' };
  assert.equal(pickDefinitions(definitions, all).length, definitions.length);
  assert.deepEqual(names(pickDefinitions(definitions, { ...all, term: 'alpha' })), ['AlphaRatio', 'German Alpha']);
  assert.deepEqual(names(pickDefinitions(definitions, { ...all, term: ' NEWZ ' })), ['Generic Newznab']);
  assert.deepEqual(names(pickDefinitions(definitions, { ...all, protocol: 'usenet' })), ['Generic Newznab']);
  assert.deepEqual(names(pickDefinitions(definitions, { ...all, language: 'de-DE' })), ['German Alpha']);
  assert.deepEqual(names(pickDefinitions(definitions, { ...all, privacy: 'semiPrivate' })), ['Anidub']);
  assert.deepEqual(names(pickDefinitions(definitions, { term: 'alpha', protocol: 'torrent', language: 'en-US', privacy: 'private' })), ['AlphaRatio']);
  assert.deepEqual(pickDefinitions(definitions, { ...all, term: 'nothing like it' }), []);
});

test('the language filter offers each language of the definitions once, sorted', () => {
  assert.deepEqual(languagesOf(definitions), ['de-DE', 'en-US', 'ru-RU']);
});

test('privacy has a text in both languages', () => {
  assert.deepEqual(['public', 'semiPrivate', 'private'].map(privacyText), ['Public', 'Semi-Private', 'Private']);
  useLang('de');
  try {
    assert.deepEqual(['public', 'semiPrivate', 'private'].map(privacyText), ['Öffentlich', 'Halbprivat', 'Privat']);
  } finally {
    useLang('en');
  }
});

test('a new indexer from a definition keeps its name, is enabled and gets the first app profile', () => {
  const fresh = newIndexer({ ...definitions[0], enable: false, appProfileId: 0 }, [{ id: 3, name: 'Standard' }, { id: 4, name: 'Other' }]);
  assert.equal(fresh.name, 'AlphaRatio');
  assert.equal(fresh.enable, true);
  assert.equal(fresh.appProfileId, 3);
});

test('a language is shown by its name in the active language, an unknown code stays as it is', () => {
  assert.equal(languageText('de-DE'), 'German (Germany)');
  assert.equal(languageText('not a code'), 'not a code');
  useLang('de');
  try {
    assert.equal(languageText('de-DE'), 'Deutsch (Deutschland)');
  } finally {
    useLang('en');
  }
});

test('bulk edit of Prowlarr indexers sends one call with the chosen ids and only the fields that are set', () => {
  const base = areaBase('p', 'prowlarr', 'indexer');
  assert.deepEqual(manageFlagsOf('indexer', 'prowlarr').map((f) => f.key), ['enable']);
  assert.deepEqual(bulkEditCall(base, [3, 5], manageChange({ enable: 'no' }, '', 2), { ids: [1], mode: 'add' }), {
    method: 'PUT',
    path: '/api/i/p/api/v1/indexer/bulk',
    body: { ids: [3, 5], enable: false, appProfileId: 2, tags: [1], applyTags: 'add' },
  });
  assert.deepEqual(bulkEditCall(base, [3], manageChange({ enable: 'yes' }, '7', '')).body, { ids: [3], enable: true, priority: 7 });
  assert.deepEqual(bulkEditCall(base, [3], manageChange({ enable: '' }, '', '')).body, { ids: [3] });
  assert.deepEqual(bulkDeleteCall(base, [3, 5]), { method: 'DELETE', path: '/api/i/p/api/v1/indexer/bulk', body: { ids: [3, 5] } });
});

test('the bulk delete text names the count and the sync to Sonarr and Radarr', () => {
  assert.match(t('prowlarr.deleteManyText', { count: 3, instance: 'prowlarr' }), /3 .*sync.*Sonarr and Radarr/i);
  useLang('de');
  try {
    assert.match(t('prowlarr.deleteManyText', { count: 3, instance: 'prowlarr' }), /3 .*Sync.*Sonarr und Radarr/);
    assert.match(t('prowlarr.deleteManyText', { count: 1, instance: 'prowlarr' }), /Sync/);
  } finally {
    useLang('en');
  }
});
