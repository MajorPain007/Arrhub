import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countHealth, countsOf, healthLabel, healthPath, healthTitle, stateOf, tipOf } from './health.ts';
import { useLang } from './i18n.ts';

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

test('the tooltip names errors first, in singular or plural', () => {
  assert.equal(healthTitle({ errors: 0, warnings: 0 }), '');
  assert.equal(healthTitle({ errors: 1, warnings: 2 }), '1 error, 2 warnings');
  assert.equal(healthTitle({ errors: 2, warnings: 0 }), '2 errors');
  assert.equal(healthTitle({ errors: 0, warnings: 1 }), '1 warning');
});

test('health is read from Sonarr, Radarr and Prowlarr, SABnzbd and Seerr are only asked for their version', () => {
  assert.equal(healthPath('sonarr', 'a'), '/api/i/a/api/v3/health');
  assert.equal(healthPath('radarr', 'b'), '/api/i/b/api/v3/health');
  assert.equal(healthPath('prowlarr', 'c'), '/api/i/c/api/v1/health');
  assert.equal(healthPath('sabnzbd', 'd'), '/api/i/d/api?mode=version&output=json');
  assert.equal(healthPath('seerr', 'e'), '/api/i/e/api/v1/status');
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
  useLang('de');
  assert.equal(healthTitle({ errors: 1, warnings: 2 }), '1 Fehler, 2 Warnungen');
  assert.equal(healthTitle({ errors: 0, warnings: 1 }), '1 Warnung');
  assert.equal(tipOf('TV', null), 'TV · Nicht erreichbar');
  useLang('en');
  assert.equal(tipOf('TV', undefined), 'TV · Checking…');
});
