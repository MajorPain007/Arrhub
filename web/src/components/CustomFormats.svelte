<script lang="ts">
  import { closeDecision } from '../lib/dialog.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import SchemaForm from './SchemaForm.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { exportFormat, importFormat, type CustomFormat, type Spec } from '../lib/customformat.ts';
  import type { Instance } from '../lib/instances.ts';
  import { draftOf, fieldsFrom, type Draft, type Failure } from '../lib/schema.ts';
  import { toast } from '../lib/toast.svelte.ts';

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
      toast(`${cf.name} saved`);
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
    toast(`${removing.name} deleted`);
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
      toast('Copied');
    } catch {
      toast('The browser does not allow copying here, select the text instead');
    }
  }

  const blank = (): CustomFormat => ({ name: '', includeCustomFormatWhenRenaming: false, specifications: [] });
</script>

<div class="bar">
  <h2>Custom Formats</h2>
  <span class="group">
    <button class="btn" onclick={startImport}>Import</button>
    <button class="btn primary" onclick={() => edit(blank())}>Add</button>
  </span>
</div>

{#if error}
  <Notice>Custom formats could not be loaded: {error}</Notice>
{:else if !items}
  <Skeleton rows={3} label="Loading custom formats…" />
{:else if items.length === 0}
  <p class="dim">Nothing set up yet.</p>
{:else}
  <table class="list">
    <thead><tr><th>Name</th><th>Conditions</th><th class="end"><span class="sr">Actions</span></th></tr></thead>
    <tbody>
      {#each items as cf (cf.id)}
        <tr>
          <td data-label="Name">{cf.name}</td>
          <td data-label="Conditions">{cf.specifications.length}</td>
          <td class="end">
            <button class="btn small" onclick={() => edit(cf)}>Edit</button>
            <button class="btn small" onclick={() => showExport(cf)}>Export</button>
            <button class="btn small danger" onclick={() => ((removing = cf), (removeOpen = true))}>Delete</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<Dialog bind:open title={editing?.id ? `Edit ${editing.name}` : 'Add custom format'} {busy} onrequestclose={cancel}>
  {#if editing}
    <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
      <label class="field"><span>Name</span><input class="input" bind:value={editing.name} /></label>
      <label class="check"><input type="checkbox" bind:checked={editing.includeCustomFormatWhenRenaming} /> Include in the renamed file name</label>
      {#each editing.specifications as s, i (i)}
        <fieldset>
          <legend>{s.implementationName ?? s.implementation}</legend>
          <label class="field"><span>Name</span><input class="input" bind:value={s.name} /></label>
          <label class="check"><input type="checkbox" bind:checked={s.negate} /> Negate</label>
          <label class="check"><input type="checkbox" bind:checked={s.required} /> Required</label>
          <SchemaForm fields={s.fields} draft={drafts[i]} original={instance.url} loadOptions={async () => []} />
          <button type="button" class="btn small danger" onclick={() => removeSpec(i)}>Remove condition</button>
        </fieldset>
      {/each}
      <label class="field">
        <span>Add condition</span>
        <select class="input" onchange={(e) => ((e.currentTarget.value && addSpec(schema[Number(e.currentTarget.value) - 1])), (e.currentTarget.value = ''))}>
          <option value="">–</option>
          {#each schema as s, i (s.implementation)}<option value={i + 1}>{s.implementationName ?? s.implementation}</option>{/each}
        </select>
      </label>
      {#each failures as f, i (i)}<Notice kind="error">{f.errorMessage}</Notice>{/each}
      {#if message}<Notice>{message}</Notice>{/if}
      <div class="actions">
        <button type="button" class="btn" disabled={busy} onclick={cancel}>Cancel</button>
        <button class="btn primary" disabled={busy}>Save</button>
      </div>
    </form>
  {/if}
</Dialog>

<Dialog bind:open={importOpen} title="Import custom format">
  <label class="field"><span>JSON</span><textarea class="input" rows="10" bind:value={importText} spellcheck="false"></textarea></label>
  {#if importError}<Notice>{importError}</Notice>{/if}
  <div class="actions">
    <button class="btn" onclick={() => (importOpen = false)}>Cancel</button>
    <button class="btn primary" disabled={!importText.trim()} onclick={runImport}>Import</button>
  </div>
</Dialog>

<Dialog bind:open={exportOpen} title="Export custom format">
  <textarea class="input" rows="12" readonly aria-label="Exported JSON" value={exported}></textarea>
  <div class="actions">
    <button class="btn" onclick={() => (exportOpen = false)}>Close</button>
    <button class="btn primary" onclick={copy}>Copy</button>
  </div>
</Dialog>

<ConfirmDialog bind:open={discardOpen} title="Discard changes?" label="Discard" danger onconfirm={async () => void (open = false)}>
  <p>The changes to {editing?.name || 'the custom format'} are not saved.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={removeOpen} title="Delete {removing?.name}?" label="Delete" danger onconfirm={remove}>
  <p>The custom format is removed from {instance.name || instance.id}, together with its scores in profiles.</p>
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
