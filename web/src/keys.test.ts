import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

const srcDir = new URL('.', import.meta.url).pathname;
const keysOf = (file: string): string[] => [...readFileSync(join(srcDir, file), 'utf8').matchAll(/\{#each ([^\n]+?) as ([^\n(]+?) \(([^\n]*?)\)\}/g)].map((m) => `${m[1]} as ${m[2]} (${m[3]})`);

test('the quality profile editor keys qualities and groups by kind and number, never by the bare number', () => {
  const keys = keysOf('components/QualityProfiles.svelte').filter((k) => /editing\.items|order|item\.items/.test(k.split(' as ')[0]));
  assert.ok(keys.length >= 3, keys.join('\n'));
  for (const k of keys) assert.match(k, /\(itemKey\(/, k);
});

test('texts and release ids from the apps are not used alone as keys', () => {
  for (const file of ['components/SearchDialog.svelte', 'pages/ManualImport.svelte']) {
    for (const k of keysOf(file)) {
      assert.doesNotMatch(k, /as why \(why\)/, `${file}: ${k}`);
      assert.doesNotMatch(k, /\(r\.guid\)/, `${file}: ${k}`);
    }
  }
});

test('warnings, disk paths and tag numbers from the apps are keyed by position, never by their own value', () => {
  const files: [string, RegExp][] = [
    ['components/QueueTable.svelte', /\(w\)/],
    ['components/SystemInfo.svelte', /\(d\.path\)/],
    ['components/RecordArea.svelte', /as t \(t\)/],
  ];
  for (const [file, bad] of files) {
    const src = readFileSync(join(srcDir, file), 'utf8');
    assert.doesNotMatch(src, new RegExp(`\\{#each [^\\n]*${bad.source}`), file);
  }
});

const risky = /\.(?:guid|title|name|downloadId|path|implementation|version|instance|date|src|label|tmdbId|tvdbId|patterns\[0\])\)$|\+/;

const unique: Record<string, Record<string, string>> = {
  'components/Ambient.svelte': { '(l.src)': 'want() in lib/layers.ts never adds a picture twice' },
  'components/SabCategories.svelte': { '(c.name)': 'SABnzbd keeps categories as config sections named by this name' },
  'components/SabRSS.svelte': { '(f.name)': 'SABnzbd keeps feeds as config sections named by this name' },
  'components/SabScheduling.svelte': { '(s.name)': 'SABnzbd keeps servers as config sections named by this name' },
  'components/SabServers.svelte': { '(s.name)': 'SABnzbd keeps servers as config sections named by this name', '(c.name)': 'one chart per server', '(d.date)': 'SABnzbd counts per day in an object keyed by date' },
  'components/SabSorting.svelte': { '(s.name)': 'SABnzbd keeps sorters as config sections named by this name', '(r.patterns[0])': 'pattern table of arrhub' },
  'components/SchemaForm.svelte': { '(f.name)': 'field names are the property names of one provider class' },
  'components/SearchBox.svelte': { "(h.instance + '/' + h.id)": 'instance id with the id of the app', '(target.instance)': 'one target per instance' },
  'pages/Activity.svelte': { '(e.instance)': 'the backend reports one error per instance', '(d.instance)': 'the backend reports one downloader per SABnzbd instance' },
  'pages/ActivityHistory.svelte': { '(e.instance)': 'the backend reports one error per instance',  },
  'components/PathInput.svelte': { '(entry.path)': 'folders of one directory listing' },
  'components/PickCards.svelte': { '(s.implementation)': 'one schema entry per provider class' },
  'pages/Api.svelte': { '(f.name)': 'openapi.json of arrhub', '(g.name)': 'openapi.json of arrhub', '(op.method + op.path)': 'openapi.json of arrhub', '(p.name)': 'openapi.json of arrhub', '(s.name)': 'openapi.json of arrhub' },
  'pages/Calendar.svelte': { '(e.instance)': 'the backend reports one error per instance' },
  'pages/Detail.svelte': { '(r.name)': 'ratings built by arrhub', '(l.name)': 'links built by arrhub' },
  'pages/Diagnostics.svelte': { '(l.kind + l.ip)': 'the backend keeps one lock per kind and address' },
  'pages/LibraryImport.svelte': { '(r.path)': 'folders of one directory listing' },
  'pages/ManualImport.svelte': { '(r.path)': 'files of one folder scan, the page uses the path as row identity' },
  'pages/ProwlarrSearch.svelte': { '(hit.guid)': 'hitRows drops a guid it has seen' },
};

const svelteFiles = readdirSync(srcDir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.svelte')).map((f) => f.split(sep).join('/'));
const eachKeys = (file: string): string[] => [...readFileSync(join(srcDir, file), 'utf8').matchAll(/\{#each [^\n]+? as [^\n]+? (\((?:[^()\n]|\([^()\n]*\))*\))\}/g)].map((m) => m[1]);

test('each blocks over app data use the id of the app or another key known to be unique', () => {
  const found: string[] = [];
  for (const file of svelteFiles) for (const key of eachKeys(file)) if (risky.test(key) && !unique[file]?.[key]) found.push(`${file}: ${key}`);
  assert.deepEqual(found, []);
});

test('translated names are never keys, two of them may be the same word in some language', () => {
  const found = svelteFiles.flatMap((file) => eachKeys(file).filter((key) => /\.(?:label|title)\)$/.test(key)).map((key) => `${file}: ${key}`));
  assert.deepEqual(found, []);
});

test('every key listed as unique is still in its file', () => {
  for (const [file, keys] of Object.entries(unique)) for (const key of Object.keys(keys)) assert.ok(eachKeys(file).includes(key), `${file}: ${key}`);
});
