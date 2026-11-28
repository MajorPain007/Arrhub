import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breathes } from './health.ts';

test('only warnings and errors breathe', () => {
  assert.equal(breathes('warn'), true);
  assert.equal(breathes('err'), true);
});

test('healthy and unknown states stay still', () => {
  assert.equal(breathes('ok'), false);
  assert.equal(breathes('unknown'), false);
});
