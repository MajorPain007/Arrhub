import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the queue page links titles, keeps priority and category to SABnzbd rows and shows the library shelf only in the history', () => {
  const src = read('pages/Activity.svelte');
  assert.match(src, /itemRoute\(item\)/);
  assert.match(src, /\{#if library && tab === 'history'\}/);
  assert.match(src, /if \(library && tab === 'history'\) loadAdded\(\)/);
  const priority = src.indexOf('aria-label="Priority of');
  const before = src.lastIndexOf('{#if', priority);
  assert.match(src.slice(before, priority), /sabControls\(item, inSab\)/);
  const move = src.indexOf('to another category');
  assert.match(src.slice(src.lastIndexOf('{#if', move), move), /sabControls\(item, inSab\)/);
  assert.match(src, /<label class="pick">/);
  assert.match(src.slice(src.lastIndexOf('{#if', src.indexOf('<label class="pick">')), src.indexOf('<label class="pick">')), /sabControls\(item, inSab\)/);
});

test('the navigation shows the queue count where the menu data asks for it', () => {
  for (const f of ['components/Sidebar.svelte', 'components/BottomNav.svelte', 'components/Segment.svelte']) assert.match(read(f), /<QueueCount /, f);
});
