import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from './testkit.ts';
import { en } from './lang/en.ts';
import { de } from './lang/de.ts';

test('restoring a backup from the list and from a file asks with a danger confirmation that names the key', () => {
  const src = read('components/Backups.svelte');
  const tags = src.match(/<ConfirmDialog\b[^\n]*>/g) ?? [];
  const restores = tags.filter((t) => t.includes('onconfirm={restore}') || t.includes('onconfirm={restoreUpload}'));
  assert.equal(restores.length, 2);
  for (const t of restores) assert.match(t, /\sdanger(?=[\s>=])/);
  for (const key of ['backup.restoreText', 'backup.uploadText'] as const) {
    assert.match(src, new RegExp(`t\\('${key}'`));
    assert.match(en[key], /The app restarts\. If the key/);
    assert.match(String(de[key]), /Die App startet neu\. Weicht der Schlüssel/);
  }
  assert.match(src, /restoreVerdict\(/);
});

test('creating a backup sends the command name backup', () => {
  assert.match(read('components/Backups.svelte'), /commandCall\(base, 'backup'\)/);
});

test('the log page has Events and Log Files with the clear actions behind a confirmation', () => {
  const src = read('components/LogView.svelte');
  for (const key of ['log.events', 'log.files', 'log.updater', 'log.clearEvents', 'log.clearFiles']) assert.ok(src.includes(`>{t('${key}')}<`), key);
  assert.match(src, /<ConfirmDialog [^\n]* danger onconfirm=\{clear\}/);
});

test('the backup page restarts the app after a restore and only opens the restore through the dialog', () => {
  const src = read('components/Backups.svelte');
  assert.match(src, /powerCall\(instance\.id, instance\.type, 'restart'\)/);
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
  assert.match(src, /saveFile\(logFilePath\(base, file, updater\), file\)/);
});
