import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LibItem } from './library.ts';
import { statusBar } from './status.ts';

const make = (over: Partial<LibItem>): LibItem => ({ id: 1, title: 'T', year: 2020, status: 'continuing', monitored: true, added: '2020-01-01', size: 0, profileId: 1, tagIds: [], missing: false, info: '', episodes: 0, files: 0, ...over });

test('unmonitored Sonarr shows the file share in grey', () => {
  assert.deepEqual(statusBar('sonarr', make({ monitored: false, episodes: 3, files: 1 })), { kind: 'unmonitored', pct: 33 });
  assert.deepEqual(statusBar('sonarr', make({ monitored: false, episodes: 8, files: 8, status: 'ended' })), { kind: 'unmonitored', pct: 100 });
  assert.deepEqual(statusBar('sonarr', make({ monitored: false, episodes: 3, files: 2 })), { kind: 'unmonitored', pct: 67 });
});

test('unmonitored Radarr is 100 with a file and 0 without', () => {
  assert.deepEqual(statusBar('radarr', make({ monitored: false, files: 1 })), { kind: 'unmonitored', pct: 100 });
  assert.deepEqual(statusBar('radarr', make({ monitored: false, files: 0 })), { kind: 'unmonitored', pct: 0 });
});

test('monitored Sonarr with missing episodes is red with the rounded share', () => {
  assert.deepEqual(statusBar('sonarr', make({ episodes: 10, files: 4 })), { kind: 'missing', pct: 40 });
  assert.deepEqual(statusBar('sonarr', make({ episodes: 3, files: 2, status: 'ended' })), { kind: 'missing', pct: 67 });
  assert.deepEqual(statusBar('sonarr', make({ episodes: 5, files: 0 })), { kind: 'missing', pct: 0 });
});

test('a complete Sonarr series is green when ended and blue while continuing', () => {
  assert.deepEqual(statusBar('sonarr', make({ episodes: 8, files: 8, status: 'ended' })), { kind: 'complete', pct: 100 });
  assert.deepEqual(statusBar('sonarr', make({ episodes: 8, files: 8, status: 'continuing' })), { kind: 'running', pct: 100 });
});

test('a monitored Sonarr series without episodes is blue at 0', () => {
  assert.deepEqual(statusBar('sonarr', make({ episodes: 0, files: 0 })), { kind: 'running', pct: 0 });
  assert.deepEqual(statusBar('sonarr', make({ episodes: 0, files: 0, status: 'ended' })), { kind: 'running', pct: 0 });
});

test('monitored Radarr movies', () => {
  assert.deepEqual(statusBar('radarr', make({ files: 1 })), { kind: 'complete', pct: 100 });
  assert.deepEqual(statusBar('radarr', make({ files: 0, missing: true })), { kind: 'missing', pct: 0 });
  assert.deepEqual(statusBar('radarr', make({ files: 0, missing: false, status: 'announced' })), { kind: 'running', pct: 0 });
});

test('pct stays within 0 and 100 for every Sonarr share', () => {
  for (let episodes = 0; episodes <= 12; episodes++) {
    for (let files = 0; files <= episodes; files++) {
      for (const monitored of [true, false]) {
        const { pct } = statusBar('sonarr', make({ monitored, episodes, files }));
        assert.ok(Number.isInteger(pct) && pct >= 0 && pct <= 100, `${files}/${episodes}`);
      }
    }
  }
});
