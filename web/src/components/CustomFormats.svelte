<script lang="ts">
  import { closeDecision } from '../lib/dialog.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import ParseDialog from './ParseDialog.svelte';
  import SchemaForm from './SchemaForm.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { exportFormat, importFormat, type CustomFormat, type Spec } from '../lib/customformat.ts';
  import type { Instance } from '../lib/instances.ts';
  import type { ArrType } from '../lib/wanted.ts';
  import { draftOf, fieldsFrom, type Draft, type Failure } from '../lib/schema.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import { look } from '../lib/look.svelte.ts';
  import { offer } from '../lib/pagetools.svelte.ts';

  let { instance }: { instance: Instance } = $props();
  let base = $derived(`/api/i/${instance.id}/api/v3/customformat`);

  let items = $state<CustomFormat[] | null>(null);
  let schema = $state<Spec[]>([]);
  let error = $state('');

  let open = $state(false);
  let editing = $state<CustomFormat | null>(null);
  let drafts = $state<Draft[]>([]);
  let start = '';
  let failures = $state<Failure[]>([]);
  let message = $state('');
  let busy = $state(false);
  let discardOpen = $state(false);
  let removing = $state<CustomFormat | null>(null);
  let removeOpen = $state(false);

  let parseOpen = $state(false);
  let importOpen = $state(false);
  let importText = $state('');
  let importError = $state('');
  let exportOpen = $state(false);
  let exported = $state('');

  async function load() {
    try {
      const [list, specs] = await Promise.all([request<CustomFormat[]>('GET', base), schema.length ? Promise.resolve(schema) : request<Spec[]>('GET', `${base}/schema`)]);
      items = list;
      schema = specs;
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  function edit(cf: CustomFormat) {
    editing = $state.snapshot(cf) as CustomFormat;
    drafts = editing.specifications.map((s) => draftOf(s.fields));
    failures = [];
    message = '';
    start = JSON.stringify(current());
    open = true;
  }

  function current(): CustomFormat {
    const cf = $state.snapshot(editing) as CustomFormat;
    const d = $state.snapshot(drafts);
    return { ...cf, specifications: cf.specifications.map((s, i) => ({ ...s, fields: fieldsFrom(s.fields, d[i]) })) };
  }

  function addSpec(s: Spec) {
    if (!editing) return;
    const copy = $state.snapshot(s) as Spec;
    editing.specifications = [...editing.specifications, { ...copy, name: copy.implementationName ?? copy.implementation }];
    drafts = [...drafts, draftOf(copy.fields)];
  }

  function removeSpec(i: number) {
    if (!editing) return;
    editing.specifications = editing.specifications.filter((_, j) => j !== i);
    drafts = drafts.filter((_, j) => j !== i);
  }

  async function save() {
    busy = true;
    try {
      const cf = current();
      if (cf.id) await request('PUT', `${base}/${cf.id}`, cf);
      else await request('POST', base, cf);
      open = false;
      toast(t('arr.saved', { name: cf.name }));
      await load();
    } catch (e) {
      failures = e instanceof ApiError ? (e.failures as Failure[]) : [];
      message = failures.length ? '' : messageOf(e);
    } finally {
      busy = false;
    }
  }

  function cancel() {
    const d = closeDecision(busy, JSON.stringify(current()) !== start);
    if (d === 'ask') discardOpen = true;
    else if (d === 'close') open = false;
  }

  async function remove() {
    if (!removing?.id) return;
    await request('DELETE', `${base}/${removing.id}`);
    open = false;
    toast(t('arr.deleted', { name: removing.name }));
    await load();
  }

  function startImport() {
    importText = '';
    importError = '';
    importOpen = true;
  }

  function runImport() {
    try {
      const cf = importFormat(importText, schema);
      importOpen = false;
      edit(cf);
    } catch (e) {
      importError = messageOf(e);
    }
  }

  function showExport(cf: CustomFormat) {
    exported = exportFormat(cf);
    exportOpen = true;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(exported);
      toast(t('common.copied'));
    } catch {
      toast(t('cf.copyBlocked'));
    }
  }

  const blank = (): CustomFormat => ({ name: '', includeCustomFormatWhenRenaming: false, specifications: [] });

  offer(() => ({
    tools: [
      { label: t('parse.title'), icon: 'search', onclick: () => (parseOpen = true) },
      { label: t('cf.import'), icon: 'download', onclick: startImport },
    ],
  }));
</script>

<section class="cards">
<div class="bar">
  <h2>{t('section.customformat')}</h2>
  <span class="group">
    <button class="btn" onclick={startImport}>{t('cf.import')}</button>
    <button class="btn primary" onclick={() => edit(blank())}>{t('arr.add')}</button>
  </span>
</div>

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('section.customformat'), error })}</Notice>
{:else if !items}
  <Skeleton rows={3} label={t('arr.loading', { name: t('section.customformat') })} />
{:else if items.length === 0}
  <p class="dim">{t('arr.empty')}</p>
{:else}
  <table class="list">
    <thead><tr><th>{t('common.name')}</th><th>{t('arr.conditions')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
    <tbody>
      {#each items as cf (cf.id)}
        <tr>
          <td data-label={t('common.name')}>{cf.name}</td>
          <td data-label={t('arr.conditions')}>{cf.specifications.length}</td>
          <td class="end">
            <button class="btn small" onclick={() => edit(cf)}>{t('common.edit')}</button>
            <button class="btn small" onclick={() => showExport(cf)}>{t('cf.export')}</button>
            <button class="btn small danger" onclick={() => ((removing = cf), (removeOpen = true))}>{t('common.delete')}</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

</section>

<Dialog bind:open title={editing?.id ? t('arr.editName', { name: editing.name }) : t('cf.add')} {busy} onrequestclose={cancel}>
  {#if editing}
    <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
      <label class="field"><span>{t('common.name')}</span><input class="input" bind:value={editing.name} /></label>
      <label class="check"><input type="checkbox" bind:checked={editing.includeCustomFormatWhenRenaming} /> {t('cf.includeRename')}</label>
      {#each editing.specifications as s, i (i)}
        <fieldset>
          <legend>{s.implementationName ?? s.implementation}</legend>
          <label class="field"><span>{t('common.name')}</span><input class="input" bind:value={s.name} /></label>
          <label class="check"><input type="checkbox" bind:checked={s.negate} /> {t('cf.negate')}</label>
          <label class="check"><input type="checkbox" bind:checked={s.required} /> {t('cf.required')}</label>
          <SchemaForm fields={s.fields} draft={drafts[i]} original={instance.url} loadOptions={async () => []} />
          <button type="button" class="btn small danger" onclick={() => removeSpec(i)}>{t('arr.removeCondition')}</button>
        </fieldset>
      {/each}
      <label class="field">
        <span>{t('arr.addCondition')}</span>
        <select class="input" onchange={(e) => ((e.currentTarget.value && addSpec(schema[Number(e.currentTarget.value) - 1])), (e.currentTarget.value = ''))}>
          <option value="">–</option>
          {#each schema as s, i (i)}<option value={i + 1}>{s.implementationName ?? s.implementation}</option>{/each}
        </select>
      </label>
      {#each failures as f, i (i)}<Notice kind="error">{f.errorMessage}</Notice>{/each}
      {#if message}<Notice>{message}</Notice>{/if}
      <div class="actions">
        {#if look.arr && editing.id}<button type="button" class="btn danger left" disabled={busy} onclick={() => ((removing = editing), (removeOpen = true))}>{t('common.delete')}</button>{/if}
        <button type="button" class="btn" disabled={busy} onclick={cancel}>{t('common.cancel')}</button>
        <button class="btn primary" disabled={busy}>{t('arr.save')}</button>
      </div>
    </form>
  {/if}
</Dialog>

<Dialog bind:open={importOpen} guard title={t('cf.importTitle')}>
  <label class="field"><span>{t('cf.json')}</span><textarea class="input" rows="10" bind:value={importText} spellcheck="false"></textarea></label>
  {#if importError}<Notice>{importError}</Notice>{/if}
  <div class="actions">
    <button class="btn" onclick={() => (importOpen = false)}>{t('common.cancel')}</button>
    <button class="btn primary" disabled={!importText.trim()} onclick={runImport}>{t('cf.import')}</button>
  </div>
</Dialog>

<Dialog bind:open={exportOpen} title={t('cf.exportTitle')}>
  <textarea class="input" rows="12" readonly aria-label={t('cf.exported')} value={exported}></textarea>
  <div class="actions">
    <button class="btn" onclick={() => (exportOpen = false)}>{t('common.close')}</button>
    <button class="btn primary" onclick={copy}>{t('common.copy')}</button>
  </div>
</Dialog>

<ParseDialog bind:open={parseOpen} type={instance.type as ArrType} instance={instance.id} />

<ConfirmDialog bind:open={discardOpen} title={t('arr.discardTitle')} label={t('arr.discard')} danger onconfirm={async () => void (open = false)}>
  <p>{editing?.name ? t('arr.discardNamed', { name: editing.name }) : t('arr.discardText')}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={removeOpen} title={t('arr.deleteTitle', { name: removing?.name ?? '' })} label={t('common.delete')} danger onconfirm={remove}>
  <p>{t('cf.removeText', { instance: instance.name || instance.id })}</p>
</ConfirmDialog>

<style>
  fieldset {
    margin: 0 0 var(--s3);
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }

  legend {
    padding: 0 var(--s1);
    color: var(--dim);
  }

  .group {
    display: flex;
    gap: var(--s2);
  }

  textarea {
    font-family: ui-monospace, monospace;
    font-size: var(--fs-s);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
