import { test } from 'node:test';
import assert from 'node:assert/strict';
import { has } from './lib/i18n.ts';
import { pagesOf } from './lib/settings.ts';

test('every settings page has a description for the overview', () => {
  for (const type of ['sonarr', 'radarr', 'prowlarr']) for (const p of pagesOf(type, 'settings')) assert.ok(has(`summary.${p.key}`), `${type} ${p.key}`);
});
