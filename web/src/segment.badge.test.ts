import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('./components/Segment.svelte', import.meta.url), 'utf8');
const block = (start: string, end: string) => src.slice(src.indexOf(start), src.indexOf(end, src.indexOf(start)));

test('the collapsed segment button shows the queue count', () => {
  assert.match(block('<button class="btn pick"', '</button>'), /<QueueCount id=\{queued\.queue\} \/>/);
});

test('the Queue entry of the collapsed segment menu shows the queue count', () => {
  assert.match(block('<div class="drop"', '</div>'), /\{s\.label\}\{#if s\.queue !== undefined\}<QueueCount id=\{s\.queue\} \/>\{\/if\}<\/a>/);
});
