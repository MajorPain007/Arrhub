import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countHealth, countsOf, healthLabel, healthPath, healthTitle, stateOf, tipOf } from './health.ts';
import { useLang } from './i18n.ts';
import { germanApps } from '../lang/apps.sample.ts';

test('errors and warnings are counted without regard to case, other types are not', () => {
  const items = [
    { type: 'error', message: 'a' },
    { type: 'Warning', message: 'b' },
    { type: 'WARNING', message: 'c' },
    { type: 'ok', message: 'd' },
    { type: 'notice', message: 'e' },
  ];
  assert.deepEqual(countHealth(items), { errors: 1, warnings: 2 });
  assert.deepEqual(countHealth([]), { errors: 0, warnings: 0 });
  assert.deepEqual(countHealth([{ type: 'ERROR', message: 'x' }]), { errors: 1, warnings: 0 });
});

test('the badge shows the sum, nothing when all is well', () => {
  assert.equal(healthLabel({ errors: 0, warnings: 0 }), '');
  assert.equal(healthLabel({ errors: 1, warnings: 2 }), '3');
  assert.equal(healthLabel({ errors: 0, warnings: 1 }), '1');
});

test('the tooltip names errors first, each with its number', () => {
  assert.equal(healthTitle({ errors: 0, warnings: 0 }), '');
  assert.equal(healthTitle({ errors: 1, warnings: 2 }), 'Error: 1, Warning: 2');
  assert.equal(healthTitle({ errors: 2, warnings: 0 }), 'Error: 2');
  assert.equal(healthTitle({ errors: 0, warnings: 1 }), 'Warning: 1');
});

test('health is read from Sonarr, Radarr and Prowlarr, SABnzbd is only asked for its version', () => {
  assert.equal(healthPath('sonarr', 'a'), '/api/i/a/api/v3/health');
  assert.equal(healthPath('radarr', 'b'), '/api/i/b/api/v3/health');
  assert.equal(healthPath('prowlarr', 'c'), '/api/i/c/api/v1/health');
  assert.equal(healthPath('sabnzbd', 'd'), '/api/i/d/api?mode=version&output=json');
  assert.equal(healthPath('other', 'f'), null);
});

test('a health list is counted, any other answer of a reachable app counts as fine', () => {
  assert.deepEqual(countsOf([{ type: 'warning', message: 'w' }]), { errors: 0, warnings: 1 });
  assert.deepEqual(countsOf({ version: '4.3.1' }), { errors: 0, warnings: 0 });
});

test('the dot is green without messages, yellow with a warning, red with an error or when not reachable', () => {
  assert.equal(stateOf({ errors: 0, warnings: 0 }), 'ok');
  assert.equal(stateOf({ errors: 0, warnings: 2 }), 'warn');
  assert.equal(stateOf({ errors: 1, warnings: 0 }), 'err');
  assert.equal(stateOf({ errors: 1, warnings: 3 }), 'err');
  assert.equal(stateOf(null), 'err');
  assert.equal(stateOf(undefined), 'unknown');
});

test('health titles and state labels follow the language', () => {
  useLang('de', germanApps);
  assert.equal(healthTitle({ errors: 1, warnings: 2 }), 'Fehler: 1, Warnung: 2');
  assert.equal(healthTitle({ errors: 0, warnings: 1 }), 'Warnung: 1');
  assert.equal(tipOf('TV', null), 'TV · Verbindung unterbrochen');
  useLang('en');
  assert.equal(tipOf('TV', undefined), 'TV · Loading');
});
