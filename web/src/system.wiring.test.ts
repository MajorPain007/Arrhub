import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from './testkit.ts';

test('restoring a backup from the list and from a file asks with a danger confirmation that names the key', () => {
  const src = read('components/Backups.svelte');
  const tags = src.match(/<ConfirmDialog\b[^\n]*>/g) ?? [];
  const restores = tags.filter((t) => t.includes('onconfirm={restore}') || t.includes('onconfirm={restoreUpload}'));
  assert.equal(restores.length, 2);
  for (const t of restores) assert.match(t, /\sdanger(?=[\s>=])/);
  assert.equal((src.match(/The app restarts\. If the key/g) ?? []).length, 2);
  assert.match(src, /restoreVerdict\(/);
});

test('the log page has Events and Log Files with the clear actions behind a confirmation', () => {
  const src = read('components/LogView.svelte');
  for (const word of ['Events', 'Log Files', 'Updater Log Files', 'Clear Events', 'Clear Log Files']) assert.match(src, new RegExp(`>${word}<`), word);
  assert.match(src, /<ConfirmDialog [^\n]* danger onconfirm=\{clear\}/);
});

test('the backup page restarts the app after a restore and only opens the restore through the dialog', () => {
  const src = read('components/Backups.svelte');
  assert.match(src, /restartCall\(base\)/);
  assert.match(src, /\(restoring = b\), \(restoreOpen = true\)/);
  assert.doesNotMatch(src, /onclick=\{[^}]*\brestore\(/);
  assert.match(src, /uploadProblem\(file\)/);
  assert.match(src, /restoreVerdict\(status\)/);
  assert.match(src, /started !== before/);
});

test('the updater view reads and clears its own files', () => {
  const src = read('components/LogView.svelte');
  assert.match(src, /ask\(updater \? 'updater' : 'files'\)/);
  assert.match(src, /logFilePath\(base, file, updater\)/);
  assert.match(src, /logFilePath\(base, name, updater\)/);
});
