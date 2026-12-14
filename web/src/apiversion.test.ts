import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { apiBase } from './lib/system.ts';
import { areaBase } from './lib/providers.ts';

const srcDir = new URL('.', import.meta.url).pathname;
const versions = { sonarr: 'v3', radarr: 'v3', prowlarr: 'v1' } as const;

for (const [type, version] of Object.entries(versions)) {
  test(`${type} building blocks call /api/${version}`, () => {
    assert.equal(apiBase('one', type), `/api/i/one/api/${version}`);
    assert.equal(areaBase('one', type, 'downloadclient'), `/api/i/one/api/${version}/downloadclient`);
    assert.equal(areaBase('one', type, 'notification'), `/api/i/one/api/${version}/notification`);
  });
}

for (const block of ['ProviderArea', 'ConfigArea', 'RecordArea', 'Tasks', 'Backups', 'Updates', 'SystemInfo', 'LogView']) {
  const text = readFileSync(join(srcDir, `components/${block}.svelte`), 'utf8');

  test(`${block} takes the API version from the instance type`, () => {
    assert.doesNotMatch(text, /api\/v\d/);
    assert.match(text, /(apiBase|areaBase)\(instance\.id, instance\.type\b/);
  });
}
