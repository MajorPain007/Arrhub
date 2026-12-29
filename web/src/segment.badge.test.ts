import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('./components/Segment.svelte', import.meta.url), 'utf8');

test('the Queue entry of the segment row shows the queue count', () => {
  assert.match(src, /\{s\.label\}\{#if s\.queue !== undefined\}<QueueCount id=\{s\.queue\} \/>\{\/if\}<\/a>/);
});
