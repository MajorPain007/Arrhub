import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const detail = () => read('./Detail.svelte');
const episodeDialog = () => read('../components/EpisodeDialog.svelte');

test('the detail page shares the queue of the app instead of asking for it again', () => {
  const src = detail();
  assert.match(src, /import\s*\{[^}]*\blive\b[^}]*\}\s*from\s*'..\/lib\/queue\.svelte\.ts'/);
  assert.match(src, /import\s*\{[^}]*\bwatchQueue\b[^}]*\}\s*from\s*'..\/lib\/queue\.svelte\.ts'/);
  assert.equal(src.includes('/api/activity/queue'), false);
});

test('neither the detail page nor the episode dialog renders raw html', () => {
  assert.equal(detail().includes('{@html'), false);
  assert.equal(episodeDialog().includes('{@html'), false);
});

test('external links of the detail page come only from linksOf', () => {
  const src = detail();
  assert.ok(src.includes('linksOf('));
  const hrefs = [...src.matchAll(/href=("[^"]*"|\{[^}]*\})/g)].map((m) => m[1]);
  assert.equal(hrefs.some((h) => h.includes('https://') || h.includes('http://')), false);
});

test('the episode dialog asks before marking a download as failed and has its tabs', () => {
  const src = episodeDialog();
  assert.ok(src.includes('ConfirmDialog'));
  assert.ok(src.includes('markFailedCall'));
  assert.ok(src.includes("const tabs = ['details', 'history', 'search'] as const;"));
  assert.ok(src.includes('t(`episode.tab.${key}`)'));
});

test('the detail page has the expand all and the monitor new seasons controls', () => {
  const src = detail().toLowerCase();
  assert.ok(src.includes("t('detail.expandall')"));
  assert.ok(src.includes("t('lib.col.monitornew')"));
});
