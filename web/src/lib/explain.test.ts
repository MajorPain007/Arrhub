import { test } from 'node:test';
import assert from 'node:assert/strict';
import { typeLabel } from './add.ts';
import { folderPath } from './detail.ts';
import { explain, type Topic } from './explain.ts';
import { helpOf, switches, warnOf, type Provider } from './providers.ts';

test('every value of a choice is explained', () => {
  const sizes: Record<Topic, number> = { monitor: 11, monitorNew: 2, seriesType: 3, availability: 3 };
  for (const [topic, size] of Object.entries(sizes)) {
    const { title, rows } = explain(topic as Topic);
    assert.ok(title);
    assert.equal(rows.length, size, topic);
    for (const r of rows) assert.ok(r.term && r.text && !/[{}]|explain\./.test(r.term + r.text), `${topic} ${r.term}`);
  }
});

test('series types show the numbering they expect', () => {
  assert.equal(typeLabel('standard'), 'Standard: Season and episode numbers (S01E05)');
  assert.equal(typeLabel('anime'), 'Anime: Absolute episode number (005)');
});

test('the folder moves to the chosen root folder with its own separator', () => {
  assert.equal(folderPath('/tv/', 'Show'), '/tv/Show');
  assert.equal(folderPath('/tv', 'Show'), '/tv/Show');
  assert.equal(folderPath('D:\\TV\\', 'Show'), 'D:\\TV\\Show');
});

test('fields of the dialogs have the help text of the app or none', () => {
  assert.match(helpOf('indexer', 'enableRss', 'Sonarr'), /Sonarr periodically/);
  assert.equal(helpOf('indexer', 'unknown', 'Sonarr'), '');
});

test('an indexer without RSS or search says so', () => {
  const indexer = { name: 'x', fields: [], enableRss: false, supportsRss: false, supportsSearch: true } as unknown as Provider;
  assert.match(warnOf('indexer', indexer, 'enableRss'), /^RSS is not supported/);
  assert.equal(warnOf('indexer', indexer, 'enableAutomaticSearch'), '');
  assert.match(warnOf('indexer', { ...indexer, supportsSearch: false }, 'enableInteractiveSearch'), /^Search is not supported/);
  assert.equal(warnOf('downloadclient', indexer, 'enable'), '');
});

test('applications of Prowlarr are switched by their sync level alone', () => {
  assert.deepEqual(switches({ name: 'x', fields: [], enable: true, syncLevel: 'fullSync' } as unknown as Provider), []);
});
