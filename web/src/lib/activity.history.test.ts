import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  historyEvents, historyFields, defaultHistoryFields, historyFieldsKey, storedHistoryFields,
  historyFieldText, ageText, historyDetails, hasDetails, type HistoryItem,
} from './activity.ts';

const base: HistoryItem = { key: 'k', instance: 'a', type: 'sonarr', event: 'grabbed', title: 'Show', time: '2026-11-21T13:50:23Z' };

test('events', () => {
  assert.deepEqual(historyEvents, ['grabbed', 'imported', 'failed', 'deleted', 'renamed', 'ignored', 'completed', 'other']);
});

test('fields and defaults', () => {
  assert.deepEqual(historyFields.map((f) => ({ key: f.key, label: f.label })), [
    { key: 'episodeTitle', label: 'Episode Title' },
    { key: 'languages', label: 'Languages' },
    { key: 'quality', label: 'Quality' },
    { key: 'formats', label: 'Formats' },
    { key: 'score', label: 'Score' },
    { key: 'client', label: 'Download Client' },
    { key: 'indexer', label: 'Indexer' },
    { key: 'group', label: 'Release Group' },
    { key: 'release', label: 'Source Title' },
    { key: 'category', label: 'Category' },
  ]);
  assert.deepEqual(defaultHistoryFields(), ['episodeTitle', 'quality', 'formats']);
  assert.equal(historyFieldsKey, 'arrhub.history.fields');
});

test('stored fields', () => {
  const def = defaultHistoryFields();
  assert.deepEqual(storedHistoryFields(null), def);
  assert.deepEqual(storedHistoryFields('{oops'), def);
  assert.deepEqual(storedHistoryFields('{"a":1}'), def);
  assert.deepEqual(storedHistoryFields('["score","bogus","quality","score"]'), ['quality', 'score']);
});

test('field text', () => {
  const it: HistoryItem = {
    ...base, episodeTitle: 'Dream', languages: ['English', 'German'], quality: 'WEBDL-720p', formats: ['x265', 'HDR'],
    score: 15, client: 'SAB', indexer: 'Demo', group: 'GRP', release: 'Rel', category: 'tv',
  };
  const t = (k: string) => historyFieldText(it, k);
  assert.equal(t('episodeTitle'), 'Dream');
  assert.equal(t('languages'), 'English, German');
  assert.equal(t('quality'), 'WEBDL-720p');
  assert.equal(t('formats'), 'x265, HDR');
  assert.equal(t('score'), '+15');
  assert.equal(t('client'), 'SAB');
  assert.equal(t('indexer'), 'Demo');
  assert.equal(t('group'), 'GRP');
  assert.equal(t('release'), 'Rel');
  assert.equal(t('category'), 'tv');
  assert.equal(historyFieldText({ ...it, score: 0 }, 'score'), '0');
  assert.equal(historyFieldText({ ...it, score: -5 }, 'score'), '-5');
});

test('missing fields are empty and sab has no score', () => {
  for (const f of historyFields) assert.equal(historyFieldText(base, f.key), f.key === 'score' ? '0' : '');
  assert.equal(historyFieldText({ ...base, type: 'sabnzbd', score: 0 }, 'score'), '');
});

test('age text', () => {
  assert.equal(ageText(1), '1 minute');
  assert.equal(ageText(59), '59 minutes');
  assert.equal(ageText(60), '1 hour');
  assert.equal(ageText(359), '5 hours');
  assert.equal(ageText(1439), '23 hours');
  assert.equal(ageText(1440), '1 day');
  assert.equal(ageText(4400), '3 days');
});

test('details in order with labels', () => {
  const it: HistoryItem = {
    ...base, message: 'boom', indexer: 'Demo', group: 'GRP', ageMinutes: 130, published: 'p', client: 'SAB',
    downloadUrl: 'd', infoUrl: 'i', source: 's', destination: 'x', reason: 'Manual',
  };
  assert.deepEqual(historyDetails(it), [
    { label: 'Indexer', value: 'Demo' },
    { label: 'Release Group', value: 'GRP' },
    { label: 'Age', value: '2 hours' },
    { label: 'Published Date', value: 'p' },
    { label: 'Download Client', value: 'SAB' },
    { label: 'Download URL', value: 'd' },
    { label: 'Info URL', value: 'i' },
    { label: 'Source', value: 's' },
    { label: 'Destination', value: 'x' },
    { label: 'Reason', value: 'Manual' },
    { label: 'Message', value: 'boom' },
  ]);
  assert.equal(hasDetails(it), true);
});

test('details skip empty entries', () => {
  assert.deepEqual(historyDetails({ ...base, ageMinutes: 0, indexer: '' }), []);
  assert.equal(hasDetails(base), false);
  assert.deepEqual(historyDetails({ ...base, reason: 'R' }), [{ label: 'Reason', value: 'R' }]);
  assert.equal(hasDetails({ ...base, message: 'm' }), true);
});
