import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftOfConfig, fieldsOf, toConfig } from './config.ts';
import { draftOfRecord, recordDef, toRecord, usageOf } from './records.ts';

const sonarr = { id: 1, renameEpisodes: false, colonReplacementFormat: 4, standardEpisodeFormat: '{Series Title}', minimumFreeSpaceWhenImporting: 100, fileDate: 'none', recycleBin: null, apiKey: 'x' };

test('fields follow the type of the value, known choices become selects, keys are secret by name, the id is left out', () => {
  const f = Object.fromEntries(fieldsOf(sonarr, 'sonarr').map((x) => [x.key, x.kind]));
  assert.deepEqual(f, { renameEpisodes: 'checkbox', colonReplacementFormat: 'select', standardEpisodeFormat: 'text', minimumFreeSpaceWhenImporting: 'number', fileDate: 'select', recycleBin: 'text', apiKey: 'secret' });
});

test('the choices of the colon replacement differ between the apps and keep the type of the app', () => {
  const s = fieldsOf({ colonReplacementFormat: 4 }, 'sonarr')[0].options!;
  assert.equal(s[4].value, 4);
  const r = fieldsOf({ colonReplacementFormat: 'smart' }, 'radarr')[0].options!;
  assert.equal(r[4].value, 'smart');
});

test('edited values return in the type of the original and untouched keys stay as they are', () => {
  const draft = draftOfConfig(sonarr);
  draft.minimumFreeSpaceWhenImporting = '250';
  draft.colonReplacementFormat = '2';
  draft.renameEpisodes = true;
  draft.recycleBin = '';
  assert.deepEqual(toConfig(sonarr, draft), { ...sonarr, minimumFreeSpaceWhenImporting: 250, colonReplacementFormat: 2, renameEpisodes: true, recycleBin: '' });
});

test('an emptied number becomes null', () => {
  assert.equal(toConfig({ a: 1 }, { a: '' }).a, null);
});

test('records: a list field becomes one entry per line, numbers and selects keep their type, other keys stay', () => {
  const def = recordDef('releaseprofile', 'sonarr')!;
  const rec = { id: 3, name: 'p', enabled: true, required: ['a', 'b'], ignored: [], tags: [2], indexerId: 0 };
  const draft = draftOfRecord(def, rec);
  assert.equal(draft.required, 'a\nb');
  draft.required = ' x \n\ny ';
  assert.deepEqual(toRecord(def, rec, draft), { ...rec, required: ['x', 'y'] });
  assert.ok(recordDef('releaseprofile', 'radarr'));
  assert.equal(recordDef('exclusions', 'radarr')!.path, 'exclusions');
  assert.equal(recordDef('exclusions', 'sonarr')!.path, 'importlistexclusion');
});

test('tag usage counts all lists of the detail', () => {
  assert.equal(usageOf({ id: 1, label: 'a', delayProfileIds: [1], seriesIds: [4, 5], notificationIds: [] }), 3);
});

test('host fields are marked locked for the protected keys only', async () => {
  const { hostFieldsOf } = await import('./config.ts');
  const f = Object.fromEntries(hostFieldsOf({ port: 1, apiKey: 'x', instanceName: 'a', logLevel: 'info' }, 'sonarr').map((x) => [x.key, x.locked]));
  assert.deepEqual(f, { port: true, apiKey: true, instanceName: false, logLevel: false });
});

test('shownValue writes Yes/No for switches and a dash for empty values', async () => {
  const { shownValue } = await import('./config.ts');
  assert.equal(shownValue(true), 'Yes');
  assert.equal(shownValue(false), 'No');
  assert.equal(shownValue(''), '–');
  assert.equal(shownValue(null), '–');
  assert.equal(shownValue(undefined), '–');
  assert.equal(shownValue(8989), '8989');
  assert.equal(shownValue('*'), '*');
});

test('a locked choice shows the label of the choice, an unknown value shows itself', async () => {
  const { hostFieldsOf, shownChoice } = await import('./config.ts');
  const f = Object.fromEntries(hostFieldsOf({ authenticationMethod: 'external', authenticationRequired: 'enabled', port: 1, bindAddress: '*', logLevel: 'info', branch: 'weird' }, 'sonarr').map((x) => [x.key, x]));
  const method = f.authenticationMethod;
  assert.equal(method.kind, 'select');
  const label = method.options!.find((o) => o.value === 'external')!.name;
  assert.notEqual(label, 'external');
  assert.equal(shownChoice(method, 'external'), label);
  assert.equal(shownChoice(f.authenticationRequired, 'enabled'), f.authenticationRequired.options!.find((o) => o.value === 'enabled')!.name);
  assert.equal(shownChoice(method, 'nope'), 'nope');
  assert.equal(shownChoice(method, ''), '–');
  assert.equal(shownChoice(f.port, 1), '1');
  assert.equal(shownChoice(f.bindAddress, '*'), '*');
});
