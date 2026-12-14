import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bulkDeleteCall, bulkEditCall, capabilitiesOf, testAllCall, testAllResults, optionAreas, toolAreas, type Provider } from './providers.ts';

const base = '/api/i/sonarr/api/v3/indexer';
const provider = (extra: Record<string, unknown>): Provider => ({ name: 'n', implementation: 'i', implementationName: 'I', fields: [], ...extra });

test('indexers, download clients, import lists and Prowlarr apps have the tools, only the first three have options', () => {
  assert.deepEqual([...toolAreas], ['indexer', 'downloadclient', 'importlist', 'applications']);
  assert.deepEqual([...optionAreas], ['indexer', 'downloadclient', 'importlist']);
});

test('test all posts to testall', () => {
  assert.deepEqual(testAllCall(base), { method: 'POST', path: `${base}/testall` });
});

test('test all results: valid, invalid and warnings', () => {
  const answer = [
    { id: 1, isValid: true, validationFailures: [] },
    { id: 2, isValid: false, validationFailures: [{ propertyName: 'BaseUrl', errorMessage: 'Unable to connect', isWarning: false }, { propertyName: '', errorMessage: 'second' }] },
  ];
  assert.deepEqual(testAllResults(answer), [
    { id: 1, ok: true, messages: [] },
    { id: 2, ok: false, messages: ['Unable to connect', 'second'] },
  ]);
});

test('test all results from something that is no array are empty', () => {
  assert.deepEqual(testAllResults(null), []);
  assert.deepEqual(testAllResults({ id: 1 }), []);
  assert.deepEqual(testAllResults('x'), []);
  assert.deepEqual(testAllResults(undefined), []);
});

test('a bulk edit sends the ids and only the given changes', () => {
  const call = bulkEditCall(base, [1, 2], { enableRss: true, priority: 5 });
  assert.equal(call.method, 'PUT');
  assert.equal(call.path, `${base}/bulk`);
  assert.deepEqual(call.body, { ids: [1, 2], enableRss: true, priority: 5 });
  assert.ok(!('tags' in (call.body as object)));
  assert.ok(!('applyTags' in (call.body as object)));
  assert.ok(!('enableAutomaticSearch' in (call.body as object)));
});

test('a bulk edit with tags carries the mode', () => {
  for (const mode of ['add', 'remove', 'replace'] as const) {
    const call = bulkEditCall(base, [3], {}, { ids: [7, 8], mode });
    assert.deepEqual(call.body, { ids: [3], tags: [7, 8], applyTags: mode });
  }
});

test('a bulk edit with tags and changes sends both', () => {
  const call = bulkEditCall(base, [3], { enable: false }, { ids: [], mode: 'replace' });
  assert.deepEqual(call.body, { ids: [3], enable: false, tags: [], applyTags: 'replace' });
});

test('a bulk delete sends only the ids', () => {
  assert.deepEqual(bulkDeleteCall(base, [4, 5]), { method: 'DELETE', path: `${base}/bulk`, body: { ids: [4, 5] } });
});

test('capabilities follow the flags in a fixed order', () => {
  const all = provider({ enableRss: true, enableAutomaticSearch: true, enableInteractiveSearch: true });
  assert.deepEqual(capabilitiesOf(all), ['RSS', 'Automatic Search', 'Interactive Search']);
  assert.deepEqual(capabilitiesOf(provider({ enableInteractiveSearch: true, enableRss: true, enableAutomaticSearch: false })), ['RSS', 'Interactive Search']);
});

test('a capability the indexer does not support is left out', () => {
  const p = provider({ enableRss: true, supportsRss: false, enableAutomaticSearch: true, supportsAutomaticSearch: true, enableInteractiveSearch: true, supportsInteractiveSearch: false });
  assert.deepEqual(capabilitiesOf(p), ['Automatic Search']);
});

test('download clients and lists have no capabilities', () => {
  assert.deepEqual(capabilitiesOf(provider({ enable: true, priority: 1 })), []);
  assert.deepEqual(capabilitiesOf(provider({ enableAutomaticAdd: true })), []);
});
