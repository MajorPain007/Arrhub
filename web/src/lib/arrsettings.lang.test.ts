import { test } from 'node:test';
import assert from 'node:assert/strict';
import { t, useLang, type Key } from './i18n.ts';
import { infoFor } from './fieldinfo.ts';
import { fieldsOf, groupsOf, shownValue } from './config.ts';
import { recordDef } from './records.ts';
import { capabilitiesOf, manageFlagsOf, switches, tagModes, type Provider } from './providers.ts';
import { commandState, intervalText, uploadProblem } from './system.ts';
import { groupError } from './qualityprofile.ts';
import { importFormat } from './customformat.ts';
import { extraFields } from './importlist.ts';
import { tokensFor } from './tokens.ts';

const provider = (more: Record<string, unknown>): Provider => ({ name: 'x', implementation: 'x', implementationName: 'X', fields: [], ...more });

test('config field labels, help, groups and units follow the language', () => {
  useLang('de');
  const bin = infoFor('mediamanagement', 'recycleBinCleanupDays', 'sonarr')!;
  assert.equal(bin.label, 'Papierkorb leeren');
  assert.equal(bin.group, 'Dateiverwaltung');
  assert.equal(bin.unit, 'Tage');
  assert.match(infoFor('mediamanagement', 'skipFreeSpaceCheckWhenImporting', 'radarr')!.help!, /Radarr/);
  assert.match(infoFor('mediamanagement', 'rescanAfterRefresh', 'sonarr')!.label, /Serienordner/);
  assert.match(infoFor('mediamanagement', 'rescanAfterRefresh', 'radarr')!.label, /Filmordner/);
  assert.equal(infoFor('naming', 'renameMovies', 'radarr')!.group, 'Filmbenennung');
  assert.match(infoFor('host', 'port', 'sonarr')!.help!, /Neustart/);
  useLang('en');
  assert.equal(infoFor('mediamanagement', 'recycleBinCleanupDays', 'sonarr')!.unit, 'days');
  assert.equal(infoFor('mediamanagement', 'rescanAfterRefresh', 'radarr')!.label, 'Rescan Movie Folder after Refresh');
});

test('config choices, unknown fields and yes or no follow the language', () => {
  useLang('de');
  const fields = fieldsOf({ id: 1, unknownThing: 3, downloadPropersAndRepacks: 'doNotPrefer' }, 'sonarr', undefined, 'mediamanagement');
  const propers = fields.find((f) => f.key === 'downloadPropersAndRepacks')!;
  assert.ok(propers.options!.some((o) => o.value === 'doNotPrefer' && o.name === 'Nicht bevorzugen'));
  assert.equal(fields.find((f) => f.key === 'unknownThing')!.group, 'Sonstiges');
  assert.equal(groupsOf(fields).at(-1)!.title, 'Sonstiges');
  assert.equal(shownValue(true), 'Ja');
  const days = fieldsOf({ firstDayOfWeek: 1 }, 'sonarr', undefined, 'ui')[0];
  assert.equal(days.options!.find((o) => o.value === 1)!.name, 'Montag');
  useLang('en');
  assert.equal(shownValue(false), 'No');
});

test('records follow the language', () => {
  useLang('de');
  const delay = recordDef('delayprofile', 'sonarr')!;
  assert.equal(delay.title({ id: 1 }), 'Standard');
  assert.equal(delay.fields[0].label, 'Bevorzugtes Protokoll');
  assert.equal(recordDef('rootfolder', 'sonarr')!.summary({ accessible: false }), 'Nicht erreichbar');
  assert.equal(recordDef('tag', 'radarr')!.fields[0].label, 'Bezeichnung');
  useLang('en');
  assert.equal(recordDef('delayprofile', 'sonarr')!.title({ id: 1 }), 'Default');
});

test('provider switches, capabilities and bulk choices follow the language', () => {
  useLang('de');
  assert.deepEqual(capabilitiesOf(provider({ enableRss: true, enableAutomaticSearch: true, enableInteractiveSearch: true })), ['RSS', 'Automatische Suche', 'Interaktive Suche']);
  assert.equal(switches(provider({ enableRss: true })).find((s) => s.key === 'enableRss')!.label, 'RSS aktivieren');
  assert.equal(switches(provider({ someNewFlag: true }))[0].label, 'Some new flag');
  assert.equal(manageFlagsOf('downloadclient', 'sonarr')[1].label, 'Abgeschlossene entfernen');
  assert.deepEqual(tagModes().map((m) => m.name), ['Hinzufügen', 'Entfernen', 'Ersetzen']);
  assert.equal(extraFields('sonarr')[0].label, 'Stammordner');
  useLang('en');
  assert.equal(manageFlagsOf('indexer', 'sonarr')[0].label, 'Enable RSS');
});

test('system texts follow the language', () => {
  useLang('de');
  assert.equal(commandState({ status: 'completed', result: 'successful' }).label, 'Fertig');
  assert.equal(intervalText(0), 'manuell');
  assert.equal(intervalText(1440), 'jeden Tag');
  assert.equal(intervalText(360), 'alle 6 Stunden');
  assert.match(uploadProblem({ name: 'x.txt', size: 1 }), /\.zip-Datei/);
  useLang('en');
  assert.equal(intervalText(360), 'every 6 hours');
});

test('profile, custom format and naming token texts follow the language', () => {
  useLang('de');
  assert.equal(groupError(1, 'x'), 'Wähle mindestens zwei Qualitäten.');
  assert.throws(() => importFormat('{', []), /kein gültiges JSON/);
  assert.equal(t(tokensFor('sonarr')[0].title as Key), 'Serie');
  assert.equal(t(tokensFor('radarr')[0].title as Key), 'Film');
  useLang('en');
});
