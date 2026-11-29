import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function uses(page: string, names: string[]): string[] {
  const word = new RegExp(`\\b(${names.join('|')})\\b`);
  const src = readFileSync(new URL(`${page}.svelte`, import.meta.url), 'utf8');
  return src.split('\n').filter((l) => word.test(l)).flatMap((l) => {
    const parts = l.match(/[\w:]+=\{[^{}]*\}|\{#if [^{}]*\}/g)?.filter((p) => word.test(p));
    return parts?.length ? parts : [l.trim()];
  });
}

const why = 'these lines set the safe defaults of deleting, moving and importing or lock buttons while a request runs; check the change and update the list';

test('Activity removes from the client only by default and locks a row while its action runs', () => {
  assert.deepEqual(uses('Activity', ['fromClient', 'blocklist', 'deleteFiles', 'busy', 'askRemove']), [
    'let busy = $state<Record<string, boolean>>({});',
    'let fromClient = $state(removeDefaults().fromClient);',
    'let blocklist = $state(removeDefaults().blocklist);',
    'let deleteFiles = $state(removeDefaults().deleteFiles);',
    'busy[key] = true;',
    'delete busy[key];',
    'function askRemove(item: QueueItem) {',
    '({ fromClient, blocklist, deleteFiles } = removeDefaults());',
    'await send(item.queueIds?.length ? removeArr(item, fromClient, blocklist) : sabDelete(item.sab!.instance, item.sab!.nzoId, deleteFiles));',
    'disabled={busy[key]}',
    'disabled={busy[item.key]}',
    'disabled={busy[item.key]}',
    'disabled={busy[item.key]}',
    'disabled={busy[item.key]}',
    'onclick={() => askRemove(item)}',
    'bind:checked={fromClient}',
    'bind:checked={blocklist}',
    'bind:checked={deleteFiles}',
  ], why);
});

test('Detail deletes without files and exclusion and edits without moving by default', () => {
  assert.deepEqual(uses('Detail', ['deleteFiles', 'exclusion', 'moveFiles', 'askDelete', 'askEdit']), [
    'let deleteFiles = $state(deleteDefaults().deleteFiles);',
    'let exclusion = $state(deleteDefaults().exclusion);',
    'let moveFiles = $state(editDefaults().moveFiles);',
    'function askDelete() {',
    '({ deleteFiles, exclusion } = deleteDefaults());',
    'const call = deleteCall(type, instance.id, id, deleteFiles, exclusion);',
    'function askEdit() {',
    '({ moveFiles } = editDefaults());',
    'const call = editCall(type, instance.id, item!, form, pathChanged(item!, form) && moveFiles);',
    'edit: askEdit,',
    'delete: askDelete,',
    'bind:checked={moveFiles}',
    "label={deleteFiles ? 'Delete with files' : 'Delete'}",
    '{#if deleteFiles}',
    'bind:checked={deleteFiles}',
    'bind:checked={exclusion}',
  ], why);
});

test('Library bulk edit does not move and bulk delete adds no exclusion by default', () => {
  assert.deepEqual(uses('Library', ['moveFiles', 'exclusion', 'askDelete', 'askEdit']), [
    'let moveFiles = $state(bulkEditDefaults().moveFiles);',
    'let exclusion = $state(bulkDeleteDefaults().exclusion);',
    'async function askEdit() {',
    '({ moveFiles } = bulkEditDefaults());',
    'moveFiles,',
    'function askDelete() {',
    '({ exclusion } = bulkDeleteDefaults());',
    'const call = bulkDeleteCall(type, instance.id, selected, exclusion);',
    'onclick={askEdit}',
    'onclick={askDelete}',
    'bind:checked={moveFiles}',
    'bind:checked={exclusion}',
  ], why);
});

test('Detail locks its buttons until a command ends', () => {
  assert.deepEqual(uses('Detail', ['busy']), [
    'let busy = $state(false);',
    'busy = true;',
    'busy = false;',
    'busy = true;',
    'busy = false;',
    'busy = false;',
    "detailActions(type).map((a) => ({ label: a.label, group: a.group, icon: icons[a.key as keyof typeof icons], danger: a.key === 'delete', disabled: busy || !item, onclick: doing[a.key] })),",
    'disabled={busy}',
    'disabled={busy}',
    'disabled={busy}',
    'disabled={busy}',
    'disabled={busy}',
    'disabled={busy}',
    'disabled={busy}',
], why);
});

test('Detail and ManualImport stop after a command when the page is left', () => {
  for (const page of ['Detail', 'ManualImport']) {
    const lines = uses(page, ['awaitCommand', 'stopped']).filter((l) => !l.startsWith('import') && l !== 'awaitCommand,');
    assert.ok(lines.length >= 2, page);
    for (let i = 0; i < lines.length; i += 2) {
      assert.match(lines[i], /awaitCommand\(.*, leave\.signal\);$/, page);
      assert.equal(lines[i + 1], "if (end.state === 'stopped') return;", page);
    }
  }
});

test('ManualImport copies by default', () => {
  assert.deepEqual(uses('ManualImport', ['mode']), [
    'let mode = $state<ImportMode>(defaultImportMode());',
    'const call = importCall(type, instance.id, chosen, mode);',
    'bind:value={mode}',
    "danger={mode === 'move'}",
    "{#if mode === 'move'}",
  ], why);
});

test('Wanted locks both search buttons while a search starts', () => {
  assert.deepEqual(uses('Wanted', ['busy']), [
    'let busy = $state(false);',
    'busy = true;',
    'busy = false;',
    "{ label: 'Search selected', icon: 'check', disabled: busy || selected.length === 0, onclick: searchChosen },",
    "{ label: 'Search all', icon: 'search', disabled: busy, onclick: () => (allOpen = true) },",
  ], why);
});
