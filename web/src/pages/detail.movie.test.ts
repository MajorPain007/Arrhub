import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const detail = () => read('./Detail.svelte');
const filesDialog = () => read('../components/FilesDialog.svelte');

test('the movie detail uses the movie helpers and keeps the shared queue', () => {
  const src = detail();
  for (const name of ['movieRatings(', 'movieDownload(', 'creditRows(', 'movieFileRow(', 'extraRows(']) assert.ok(src.includes(name), name);
  assert.ok(src.includes('live'));
  assert.ok(src.includes('watchQueue'));
  assert.equal(src.includes('/api/activity/queue'), false);
});

test('cast and crew show only names and roles without pictures', () => {
  const src = detail();
  assert.equal(src.includes('headshot'), false);
  assert.equal(src.includes('MediaCoverProxy'), false);
});

test('deleting a movie file goes through a confirm dialog', () => {
  const src = detail();
  assert.ok(src.includes('deleteFileCall'));
  assert.ok(src.includes('ConfirmDialog'));
  assert.ok(src.includes("t('detail.deleteFile')"));
});

test('the movie detail has its section headings', () => {
  const src = detail();
  for (const key of ['files', 'extraFiles', 'cast', 'crew']) assert.ok(src.includes(`<h3>{t('detail.${key}')}</h3>`), key);
});

test('the files dialog can preselect and the detail renders no raw html', () => {
  assert.ok(filesDialog().includes('preselect'));
  assert.equal(detail().includes('{@html'), false);
});

test('deleting a file only asks, and removes it from the confirmation', () => {
  const src = detail();
  const ask = src.match(/function askDeleteFile\([^)]*\)\s*\{[^}]*\}/);
  assert.ok(ask);
  assert.equal(ask[0].includes('removeFile'), false);
  assert.equal(ask[0].includes('request('), false);
  assert.match(src, /<ConfirmDialog bind:open=\{deletingFile\}[^>]*onconfirm=\{removeFile\}/);
});

test('the file dialog is preselected only by the edit button of a file', () => {
  const src = detail();
  assert.match(src, /<FilesDialog[^>]*preselect=\{fileEdit\}/);
  assert.match(src, /fileEdit = pick;/);
  assert.match(src, /dialog\('files', undefined, fileId\)/);
  assert.equal(src.includes("files: () => dialog('files'),"), true);
});
