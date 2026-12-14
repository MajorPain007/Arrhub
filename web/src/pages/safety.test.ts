import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function source(page: string): string {
  return readFileSync(new URL(`${page.includes('/') ? '../' : ''}${page}.svelte`, import.meta.url), 'utf8');
}

function uses(page: string, names: string[]): string[] {
  const word = new RegExp(`\\b(${names.join('|')})\\b`);
  const src = source(page);
  return src.split('\n').filter((l) => word.test(l)).flatMap((l) => {
    const parts = l.match(/[\w:]+=\{[^{}]*\}|\{#if [^{}]*\}/g)?.filter((p) => word.test(p));
    return parts?.length ? parts : [l.trim()];
  });
}

const why = 'these lines set the safe defaults of deleting, moving and importing or lock buttons while a request runs; check the change and update the list';

test('Activity removes from the client only by default and locks a row while its action runs', () => {
  assert.deepEqual(uses('Activity', ['method', 'blocklist', 'deleteFiles', 'busy', 'askRemove']), [
    'let busy = $state<Record<string, boolean>>({});',
    'let method = $state<RemovalMethod>(removeDefaults().method);',
    'let blocklist = $state<BlocklistMode>(removeDefaults().blocklist);',
    'let deleteFiles = $state(removeDefaults().deleteFiles);',
    'busy[key] = true;',
    'delete busy[key];',
    'function askRemove(items: QueueItem[]) {',
    '({ method, blocklist, deleteFiles } = removeDefaults());',
    'for (const call of removeCalls(items, method, blocklist)) await send(call);',
    'for (const i of removeSabItems) await send(sabDelete(i.sab!.instance, i.sab!.nzoId, deleteFiles));',
    'busy.grab = true;',
    'delete busy.grab;',
    "{ label: t('act.grabSelected'), icon: 'download', disabled: grabbable.length === 0 || busy.grab, onclick: () => void grab() },",
    "{ label: t('act.removeSelected'), icon: 'trash', danger: true, disabled: chosen.length === 0, onclick: () => askRemove(chosen) },",
    'disabled={busy[key]}',
    'disabled={busy[item.key]}',
    'disabled={busy[item.key]}',
    'disabled={busy[item.key]}',
    'disabled={busy[item.key]}',
    'onclick={() => askRemove([item])}',
    "<legend>{t('act.method')}</legend>",
    'bind:group={method}',
    '{#if method === m}',
    "<legend>{t('menu.blocklist')}</legend>",
    'bind:group={blocklist}',
    '{#if blocklist === value}',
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
    "label={deleteFiles ? t('detail.deleteWithFiles') : t('common.delete')}",
    '{#if deleteFiles}',
    'bind:checked={deleteFiles}',
    'bind:checked={exclusion}',
  ], why);
});

test('Library bulk edit does not move and bulk delete adds no exclusion by default', () => {
  assert.deepEqual(uses('Library', ['moveFiles', 'exclusion', 'askDelete', 'askEdit']), [
    'let moveFiles = $state(bulkEditDefaults().moveFiles);',
    'let exclusion = $state(bulkDeleteDefaults().exclusion);',
    'async function askEdit(ids: number[] = selected) {',
    '({ moveFiles } = bulkEditDefaults());',
    'moveFiles,',
    'function askDelete() {',
    '({ exclusion } = bulkDeleteDefaults());',
    'const call = bulkDeleteCall(type, instance.id, selected, exclusion);',
    'onclick={() => askEdit()}',
    'onclick={askDelete}',
    'onclick={() => askEdit([i.id])}',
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
    "detailActions(type).map((a) => ({ label: a.key === 'expand' ? (allOpen ? t('detail.collapseAll') : t('detail.expandAll')) : a.label, group: a.group, icon: icons[a.key as keyof typeof icons], danger: a.key === 'delete', disabled: busy || !item, onclick: doing[a.key] })),",
    'disabled={busy}',
    'disabled={busy}',
    'disabled={busy}',
    'disabled={busy}',
    'disabled={busy}',
    'disabled={busy}',
    'disabled={busy}',
    'disabled={busy}',
    'disabled={busy}',
    '{busy}',
], why);
});

test('Detail, ManualImport and RenameDialog stop after a command when the page is left', () => {
  for (const page of ['Detail', 'ManualImport', 'components/RenameDialog']) {
    const lines = uses(page, ['awaitCommand', 'stopped']).filter((l) => !l.startsWith('import') && l !== 'awaitCommand,');
    assert.ok(lines.length >= 2, page);
    for (let i = 0; i < lines.length; i += 2) {
      assert.match(lines[i], /awaitCommand\(.*, leave\.signal\);$/, page);
      assert.equal(lines[i + 1], "if (end.state === 'stopped') return;", page);
    }
  }
});

test('Detail, ManualImport and RenameDialog abort their commands in onDestroy', () => {
  for (const page of ['Detail', 'ManualImport', 'components/RenameDialog']) {
    assert.match(source(page), /onDestroy\(\(\) => (leave\.abort\(\)|\{\s*leave\.abort\(\);\s*\})\)/, page);
  }
});

test('RenameDialog locks its rename button while a request runs', () => {
  const buttons = source('components/RenameDialog').split('\n').map((l) => l.trim()).filter((l) => l.startsWith('<button') && l.includes('onclick={rename}'));
  assert.equal(buttons.length, 1, why);
  assert.match(buttons[0], /\sdisabled=\{busy \|\|/, why);
});

function guarded(page: string, name: string, opener: RegExp, danger = /\sdanger(?=[\s>])/) {
  const src = source(page);
  assert.match(src, new RegExp(`function ${name}\\(`), `${page}: ${name} is defined`);
  assert.match(src, opener, `${page}: the confirmation is opened by this line`);
  const tags = src.match(/<ConfirmDialog\b[^\n]*>/g) ?? [];
  const mine = tags.filter((t) => t.includes(`onconfirm={${name}}`));
  assert.equal(mine.length, 1, `${page}: ${name} is wired to exactly one ConfirmDialog`);
  assert.match(mine[0], danger, `${page}: the ConfirmDialog for ${name} is danger`);
  let rest = src;
  for (const t of mine) rest = rest.replace(t, '');
  rest = rest.replace(new RegExp(`function ${name}\\(`), '');
  rest = rest.replace(/\bt\(['`][\w.${}]*['`]/g, 't(');
  assert.doesNotMatch(rest, new RegExp(`\\b${name}\\b`), `${page}: ${name} is only reachable through its ConfirmDialog`);
}

test('destructive actions run only through a danger ConfirmDialog', () => {
  guarded('components/FilesDialog', 'remove', /onclick=\{ask\}/);
  guarded('components/Blocklist', 'remove', /open = true;/);
  guarded('components/Blocklist', 'clearAll', /\(clearing = true\)/);
  guarded('ActivityHistory', 'markAsFailed', /onclick=\{\(\) => \{ failing = item; failOpen = true; \}\}/);
  guarded('ManualImport', 'run', /onclick=\{\(\) => \(confirming = true\)\}/, /\sdanger=\{mode === 'move'\}/);
  guarded('Detail', 'remove', /delete: askDelete,/);
  guarded('components/ProviderArea', 'remove', /\(removeOpen = true\)/);
  guarded('components/CustomFormats', 'remove', /\(removeOpen = true\)/);
  guarded('components/QualityProfiles', 'remove', /removeOpen = true;/);
  guarded('components/RecordArea', 'remove', /\(removeOpen = true\)/);
  guarded('components/Backups', 'remove', /\(removeOpen = true\)/);
  guarded('components/Backups', 'restoreUpload', /uploadOpen = true;/);
  guarded('components/LogView', 'clear', /clearOpen = true;/);
  guarded('pages/Settings', 'remove', /deleteOpen = true;/);
  guarded('pages/Settings', 'revoke', /revokeOpen = true;/);
  guarded('pages/Library', 'removeSelected', /deleting = true;/);
  guarded('pages/Activity', 'remove', /removeOpen = true;/);
});

test('a rejected release is downloaded only after a danger confirmation', () => {
  const src = source('components/SearchDialog');
  assert.match(src, /if \(!row\.rejected\) return void grabNow\(row\);\n\s+grabbing = row;\n\s+confirming = true;/);
  assert.match(src, /<ConfirmDialog bind:open=\{confirming\}[^\n]* danger onconfirm=\{\(\) => grab\(grabbing!\)\}>/);
  assert.equal(src.match(/\bgrab\(/g)?.length, 3);
});

test('ManualImport copies by default', () => {
  assert.deepEqual(uses('ManualImport', ['mode']), [
    'let mode = $state<ImportMode>(defaultImportMode());',
    'const call = importCall(type, instance.id, chosen, mode);',
    'mode = defaultImportMode();',
    "<span>{t('import.mode')}</span>",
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
    'busy = true;',
    'busy = false;',
    "{ label: t('lib.searchSelected'), icon: 'check', disabled: busy || selected.length === 0, onclick: searchChosen },",
    "{ label: t('lib.searchAll'), icon: 'search', disabled: busy, onclick: () => (allOpen = true) },",
    "{ label: t('wanted.unmonitorSelected'), icon: 'bookmark', disabled: busy || selected.length === 0, onclick: () => (unmonitorOpen = true) },",
    'disabled={busy}',
  ], why);
});

test('Wanted row buttons search exactly their own row', () => {
  const src = source('Wanted');
  assert.match(src, /aria-label=\{t\('wanted\.autoSearchOf'[^\n]*\} disabled=\{busy\} onclick=\{\(\) => searchOne\(row\)\}/);
  assert.match(src, /aria-label=\{t\('wanted\.interactiveOf'[^\n]*\} onclick=\{\(\) => interactive\(row\)\}/);
  assert.match(src, /await send\(searchSelected\(type, instance\.id, \[row\.id\]\)\);/);
  assert.match(src, /startSearch\(instance\.id, type, interactiveTarget\(type, row\), /);
  assert.equal(src.match(/\bsearchSelected\(/g)?.length, 2);
  assert.match(src, /\$\{wantedFieldsKey\(instance\.type as ArrType\)\}\.\$\{kind\}/);
});

test('Wanted unmonitors only the selection and only after a confirmation that names the number', () => {
  const src = source('Wanted');
  const tags = src.match(/<ConfirmDialog\b[^\n]*>/g)?.filter((t) => t.includes('onconfirm={unmonitor}')) ?? [];
  assert.equal(tags.length, 1);
  assert.match(tags[0], /title=\{t\(per\('unmonitorAsk'\), \{ count: selected\.length \}\)\}/);
  assert.equal(src.match(/\bunmonitor\(/g)?.length, 1);
  assert.match(src, /const ids = selected;\n\s+actionError = '';\n\s+await send\(unmonitorCall\(type, instance\.id, ids\)\);/);
});

test('Setup and CreateLogin reload the status on a 409 like on a 403', () => {
  const failed = source('Setup').match(/function failed\(e: unknown\) \{[^}]*\}/)?.[0] ?? '';
  assert.match(failed, /403/);
  assert.match(failed, /409/);
  assert.match(failed, /ondone\(\)/);
  assert.match(source('Setup'), /<CreateLogin [^>]*onerror=\{failed\}/);
});

test('Library renames only from the preview dialog after a confirm and never moves or deletes files in bulk', () => {
  assert.deepEqual(uses('Library', ['renaming', 'bulkRenameCall', 'deleteFiles', 'tagging', 'monitoring']), [
    'let tagging = $state(false);',
    'let monitoring = $state(false);',
    'let renaming = $state(false);',
    'tagging = true;',
    "if (!monitorHow) throw new Error(t('monitoring.choose'));",
    'onclick={() => ((monitorHow = \'\'), (monitoring = true))}',
    'onclick={() => (renaming = true)}',
    'bind:open={tagging}',
    'bind:open={monitoring}',
    '<option value="">{t(\'monitoring.chooseOption\')}</option>',
    'bind:open={renaming}',
  ], why);
  assert.ok(source('Library').includes("<p>{t('library.monitoringHint', { title: count(selected.length) })}</p>"), why);
  assert.deepEqual(uses('components/BulkRenameDialog', ['bulkRenameCall', 'onconfirm']), [
    "import { bulkRenameCall, bulkRenamePreviewUrls, renameCounts } from '../lib/library.ts';",
    'const call = bulkRenameCall(type, instance, rows.map(([id]) => id));',
    'onconfirm={rename}',
  ], why);
});

test('General settings show locked host fields read-only and send their original values', () => {
  assert.deepEqual(uses('components/ConfigArea', ['isHost', 'hostPayload', 'locked', 'shownValue']), [
    "import { draftOfConfig, fieldsOf, groupsOf, hostFieldsOf, shownChoice, shownFields, shownValue, toConfig, type Config } from '../lib/config.ts';",
    "import { hostPayload } from '../lib/host.ts';",
    "let isHost = $derived(path === 'host');",
    'let fields = $derived(config ? (isHost ? hostFieldsOf(config, instance.type) : fieldsOf(config, instance.type, undefined, path)) : []);',
    'let editable = $derived(fields.filter((f) => !f.locked));',
    'let locked = $derived(fields.filter((f) => f.locked));',
    "config = await request<Config>('PUT', `${base}/config/${path}/${config.id}`, isHost ? hostPayload(config, edited) : edited);",
    '{#if !f.options?.some((o) => o.value === draft[f.key])}<option value={draft[f.key]}>{shownValue(draft[f.key])}</option>{/if}',
    '{#if locked.length}',
    '{#each locked as f (f.key)}',
  ], why);
});

test('SABnzbd history moves to the archive and keeps files by default, every delete and purge asks first', () => {
  assert.deepEqual(uses('ActivityHistory', ['permanent', 'purgeFiles', 'purgeWhat', 'askDelete', 'askPurge']), [
    'let permanent = $state(purgeDefaults().permanent);',
    'let purgeWhat = $state(purgeDefaults().what);',
    'let purgeFiles = $state(purgeDefaults().deleteFiles);',
    'function askDelete(items: HistoryItem[]) {',
    'permanent = purgeDefaults().permanent;',
    'function askPurge() {',
    '({ what: purgeWhat, deleteFiles: purgeFiles, permanent } = purgeDefaults());',
    'onclick={askPurge}',
    'onclick={() => askDelete(chosen)}',
    'onclick={() => askDelete([item])}',
    "<ConfirmDialog bind:open={deleteOpen} title={t('hist.deleteTitle', { name: deleting.length === 1 ? deleting[0].title : count(deleting.length) })} label={t('common.delete')} danger onconfirm={() => many(sabHistoryDelete(only!, deleting.map((i) => i.nzoId!), archive || permanent), t('hist.deleted', { name: count(deleting.length) }))}>",
    'bind:checked={permanent}',
    "onconfirm={() => many(sabPurge(only!, purgeWhat, purgeFiles, permanent), t('hist.purged'))}",
    'bind:group={purgeWhat}',
    'bind:group={purgeWhat}',
    "{#if purgeWhat === 'failed'}",
    'bind:checked={purgeFiles}',
    'bind:checked={permanent}',
  ], why);
});
