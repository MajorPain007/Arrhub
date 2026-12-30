import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftExtras, extraFields, missingExtras, refreshText, withExtras } from './importlist.ts';
import { hasTags, type Provider } from './providers.ts';

const keys = (type: string) => extraFields(type).map((e) => e.key);
const values = (type: string, key: string) => extraFields(type).find((e) => e.key === key)?.options?.map((o) => o.value);

test('Sonarr lists have these extra fields in this order', () => {
  assert.deepEqual(extraFields('sonarr').map((e) => [e.key, e.kind]), [
    ['searchForMissingEpisodes', 'checkbox'],
    ['shouldMonitor', 'select'],
    ['monitorNewItems', 'select'],
    ['rootFolderPath', 'root'],
    ['qualityProfileId', 'profile'],
    ['seriesType', 'select'],
    ['seasonFolder', 'checkbox'],
  ]);
});

test('Radarr lists have these extra fields in this order', () => {
  assert.deepEqual(extraFields('radarr').map((e) => [e.key, e.kind]), [
    ['monitor', 'select'],
    ['searchOnAdd', 'checkbox'],
    ['minimumAvailability', 'select'],
    ['qualityProfileId', 'profile'],
    ['rootFolderPath', 'root'],
  ]);
});

test('other apps have none and every field has a label', () => {
  assert.deepEqual(extraFields('prowlarr'), []);
  assert.deepEqual(extraFields('sabnzbd'), []);
  for (const type of ['sonarr', 'radarr']) {
    for (const e of extraFields(type)) assert.notEqual(e.label.trim(), '', e.key);
  }
});

test('selects offer the values the apps accept', () => {
  assert.ok(values('sonarr', 'shouldMonitor')?.includes('all'));
  assert.ok(values('sonarr', 'shouldMonitor')?.includes('none'));
  assert.deepEqual(values('sonarr', 'monitorNewItems'), ['all', 'none']);
  assert.deepEqual(values('sonarr', 'seriesType'), ['standard', 'daily', 'anime']);
  assert.deepEqual(values('radarr', 'monitor'), ['movieOnly', 'movieAndCollection', 'none']);
  assert.deepEqual(values('radarr', 'minimumAvailability'), ['announced', 'inCinemas', 'released']);
  for (const type of ['sonarr', 'radarr']) {
    for (const e of extraFields(type).filter((x) => x.kind === 'select')) {
      assert.ok((e.options?.length ?? 0) > 1, e.key);
      for (const o of e.options ?? []) assert.notEqual(o.name, '');
    }
  }
});

test('the draft takes the values of the list and fills gaps with defaults', () => {
  assert.deepEqual(draftExtras({}, 'sonarr'), {
    rootFolderPath: '',
    qualityProfileId: 0,
    shouldMonitor: values('sonarr', 'shouldMonitor')?.[0],
    monitorNewItems: 'all',
    seriesType: 'standard',
    seasonFolder: false,
    searchForMissingEpisodes: false,
  });
  assert.deepEqual(draftExtras({ monitor: 'none', searchOnAdd: true, rootFolderPath: '/tv', qualityProfileId: 4, name: 'x' }, 'radarr'), {
    rootFolderPath: '/tv',
    qualityProfileId: 4,
    monitor: 'none',
    minimumAvailability: 'announced',
    searchOnAdd: true,
  });
  assert.deepEqual(draftExtras({ rootFolderPath: '/tv' }, 'prowlarr'), {});
});

test('saving copies the draft into the list, the profile as a number, everything else stays', () => {
  const p = { name: 'L', tags: [1], fields: [{ name: 'a' }], seasonFolder: true, rootFolderPath: '/old', qualityProfileId: 1 };
  const before = structuredClone(p);
  const out = withExtras(p, 'sonarr', { rootFolderPath: '/new', qualityProfileId: '3', seasonFolder: false });
  assert.equal(out.rootFolderPath, '/new');
  assert.strictEqual(out.qualityProfileId, 3);
  assert.equal(out.seasonFolder, false);
  assert.deepEqual(out.tags, [1]);
  assert.deepEqual(out.fields, [{ name: 'a' }]);
  assert.equal(out.name, 'L');
  assert.deepEqual(p, before);
  assert.notStrictEqual(out, p);
});

test('saving ignores draft keys that belong to no field of the app', () => {
  const out = withExtras({ name: 'L' }, 'radarr', { monitor: 'none', shouldMonitor: 'all', evil: 1 });
  assert.equal(out.monitor, 'none');
  assert.ok(!('shouldMonitor' in out));
  assert.ok(!('evil' in out));
});

test('missing extras are an empty root folder and no profile, in field order', () => {
  assert.deepEqual(missingExtras('sonarr', { rootFolderPath: '', qualityProfileId: 0 }), ['rootFolderPath', 'qualityProfileId']);
  assert.deepEqual(missingExtras('sonarr', { rootFolderPath: '   ', qualityProfileId: '' }), ['rootFolderPath', 'qualityProfileId']);
  assert.deepEqual(missingExtras('radarr', { rootFolderPath: '/tv', qualityProfileId: null }), ['qualityProfileId']);
  assert.deepEqual(missingExtras('radarr', {}), ['qualityProfileId', 'rootFolderPath']);
  assert.deepEqual(missingExtras('radarr', { rootFolderPath: '/tv', qualityProfileId: 2 }), []);
  assert.deepEqual(missingExtras('prowlarr', {}), []);
});

const base: Provider = { name: 'x', implementation: 'i', implementationName: 'I', fields: [] };

test('tags are offered only where the area has a tags array', () => {
  assert.equal(hasTags({ ...base, tags: [] }), true);
  assert.equal(hasTags({ ...base, tags: [1, 2] }), true);
  assert.equal(hasTags(base), false);
  assert.equal(hasTags({ ...base, tags: 'x' }), false);
  assert.equal(hasTags({ ...base, tags: null }), false);
});

test('a select value the app sends but the list does not offer falls back to the first option', () => {
  assert.equal(draftExtras({ shouldMonitor: 'unknown' }, 'sonarr').shouldMonitor, 'all');
  assert.equal(draftExtras({ minimumAvailability: 'tba' }, 'radarr').minimumAvailability, 'announced');
  assert.equal(draftExtras({ minimumAvailability: 'released' }, 'radarr').minimumAvailability, 'released');
});

test('the refresh hint reads the time span of the app', () => {
  assert.equal(refreshText('12:00:00'), 'List will refresh every 12 hour(s)');
  assert.equal(refreshText('1.06:00:00'), 'List will refresh every 30 hour(s)');
  assert.equal(refreshText('00:30:00'), 'List will refresh every 30 minute(s)');
});
