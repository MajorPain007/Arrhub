import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withRevision } from './files.ts';

const base = { quality: { id: 7, name: 'Bluray-1080p' }, revision: { version: 1, real: 0, isRepack: false } };

test('proper sets version 2 and real sets real 1', () => {
  assert.deepEqual(withRevision(base, true, false).revision, { version: 2, real: 0, isRepack: false });
  assert.deepEqual(withRevision(base, false, true).revision, { version: 1, real: 1, isRepack: false });
  assert.deepEqual(withRevision(base, true, true).revision, { version: 2, real: 1, isRepack: false });
});

test('neither flag gives the plain revision and the quality and input stay untouched', () => {
  const copy = structuredClone(base);
  const out = withRevision(base, false, false);
  assert.deepEqual(out, base);
  assert.deepEqual(base, copy);
  assert.equal(out.quality, base.quality);
});
