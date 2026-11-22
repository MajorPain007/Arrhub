<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import SchemaForm from './SchemaForm.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { areaBase, deleteCall, isDisabled, saveCall, switches, testCall, type Area, type Provider } from '../lib/providers.ts';
  import { draftOf, fieldsFrom, optionsOf, otherFailures, type Draft, type Failure } from '../lib/schema.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance, area, label }: { instance: Instance; area: Area; label: string } = $props();
  let base = $derived(areaBase(instance.id, area));

  let items = $state<Provider[] | null>(null);
  let error = $state('');
  let schemas = $state<Provider[] | null>(null);
  let pickOpen = $state(false);
  let pickError = $state('');

  let editOpen = $state(false);
  let editing = $state<Provider | null>(null);
  let start = '';
  let draft = $state<Draft>({});
  let failures = $state<Failure[]>([]);
  let message = $state('');
  let passed = $state(false);
  let busy = $state(false);
  let discardOpen = $state(false);
  let forceOpen = $state(false);
  let removing = $state<Provider | null>(null);
  let removeOpen = $state(false);

  async function load() {
    try {
      items = await request<Provider[]>('GET', base);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  async function openPicker() {
    pickOpen = true;
    if (schemas) return;
    try {
      schemas = (await request<Provider[]>('GET', `${base}/schema`)).sort((a, b) => a.implementationName.localeCompare(b.implementationName));
      pickError = '';
    } catch (e) {
      pickError = messageOf(e);
    }
  }

  function edit(p: Provider) {
    const copy = $state.snapshot(p) as Provider;
    if (!copy.id) copy.name = copy.implementationName;
    editing = copy;
    draft = draftOf(copy.fields);
    failures = [];
    message = '';
    passed = false;
    start = JSON.stringify(current());
    pickOpen = false;
    editOpen = true;
  }

  function current(): Provider {
    const p = $state.snapshot(editing) as Provider;
    return { ...p, fields: fieldsFrom(p.fields, $state.snapshot(draft)) };
  }

  function show(e: unknown) {
    failures = e instanceof ApiError ? (e.failures as Failure[]) : [];
    message = failures.length ? '' : messageOf(e);
  }

  async function runTest() {
    busy = true;
    passed = false;
    try {
      const c = testCall(base);
      await request(c.method, c.path, current());
      failures = [];
      message = '';
      passed = true;
    } catch (e) {
      show(e);
    } finally {
      busy = false;
    }
  }

  async function save(force: boolean) {
    busy = true;
    passed = false;
    try {
      const p = current();
      const c = saveCall(base, p, force);
      await request(c.method, c.path, p);
      editOpen = false;
      toast(`${p.name} saved`);
      await load();
    } catch (e) {
      show(e);
      if (failures.length && failures.every((f) => f.isWarning)) forceOpen = true;
    } finally {
      busy = false;
    }
  }

  function cancel() {
    if (JSON.stringify(current()) !== start) discardOpen = true;
    else editOpen = false;
  }

  async function remove() {
    if (!removing?.id) return;
    const c = deleteCall(base, removing.id);
    await request(c.method, c.path);
    toast(`${removing.name} deleted`);
    await load();
  }

  async function options(action: string) {
    return optionsOf(await request('POST', `${base}/action/${action}`, current()));
  }

  let general = $derived(editing ? otherFailures(failures, editing.fields) : []);
</script>

<div class="bar">
  <h2>{label}</h2>
  <button class="btn primary" onclick={openPicker}>Add</button>
</div>

{#if error}
  <Notice>{label} could not be loaded: {error}</Notice>
{:else if !items}
  <Skeleton rows={3} label="Loading {label}…" />
{:else if items.length === 0}
  <p class="dim">Nothing set up yet.</p>
{:else}
  <table class="list">
    <thead><tr><th>Name</th><th>Type</th><th>Status</th><th class="end"><span class="sr">Actions</span></th></tr></thead>
    <tbody>
      {#each items as p (p.id)}
        <tr>
          <td data-label="Name">{p.name}</td>
          <td data-label="Type">{p.implementationName}</td>
          <td data-label="Status">{#if isDisabled(p)}<span class="badge">Disabled</span>{:else}<span class="badge ok">Enabled</span>{/if}</td>
          <td class="end">
            <button class="btn small" onclick={() => edit(p)}>Edit</button>
            <button class="btn small danger" onclick={() => ((removing = p), (removeOpen = true))}>Delete</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<Dialog bind:open={pickOpen} title="Add to {label}">
  {#if pickError}
    <Notice>The choices could not be loaded: {pickError}</Notice>
  {:else if !schemas}
    <Skeleton rows={4} label="Loading the choices…" />
  {:else}
    <div class="choices">
      {#each schemas as s (s.implementation)}<button class="btn" onclick={() => edit(s)}>{s.implementationName}</button>{/each}
    </div>
  {/if}
  <div class="actions"><button class="btn" onclick={() => (pickOpen = false)}>Cancel</button></div>
</Dialog>

<Dialog bind:open={editOpen} title={editing?.id ? `Edit ${editing.name}` : `Add ${editing?.implementationName ?? ''}`} busy={editOpen}>
  {#if editing}
    <form onsubmit={(e) => (e.preventDefault(), save(false))} novalidate>
      <label class="field"><span>Name</span><input class="input" bind:value={editing.name} /></label>
      {#each switches(editing) as s (s.key)}
        <label class="check"><input type="checkbox" checked={editing[s.key] === true} onchange={(e) => editing && (editing[s.key] = e.currentTarget.checked)} /> {s.label}</label>
      {/each}
      {#if typeof editing.priority === 'number'}
        <label class="field"><span>Priority</span><input class="input" type="number" min="1" max="50" bind:value={editing.priority} /></label>
      {/if}
      {#key editing.implementation}
        <SchemaForm fields={editing.fields} {draft} {failures} original={instance.url} loadOptions={options} />
      {/key}
      {#each general as f, i (i)}<Notice kind={f.isWarning ? 'info' : 'error'}>{f.errorMessage}</Notice>{/each}
      {#if message}<Notice>{message}</Notice>{/if}
      {#if passed}<Notice kind="ok">Test passed.</Notice>{/if}
      {#if editing.infoLink}<p class="dim"><a href={editing.infoLink} target="_blank" rel="noopener noreferrer">About {editing.implementationName}</a></p>{/if}
      <div class="actions">
        <button type="button" class="btn" disabled={busy} onclick={cancel}>Cancel</button>
        <button type="button" class="btn" disabled={busy} onclick={runTest}>{busy ? 'Working…' : 'Test'}</button>
        <button class="btn primary" disabled={busy}>Save</button>
      </div>
    </form>
  {/if}
</Dialog>

<ConfirmDialog bind:open={discardOpen} title="Discard changes?" label="Discard" danger onconfirm={async () => void (editOpen = false)}>
  <p>The changes to {editing?.name} are not saved.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={forceOpen} title="Save with warnings?" label="Save anyway" onconfirm={() => save(true)}>
  <p>The app warns about these settings. Save them anyway?</p>
</ConfirmDialog>

<ConfirmDialog bind:open={removeOpen} title="Delete {removing?.name}?" label="Delete" danger onconfirm={remove}>
  <p>{removing?.name} ({removing?.implementationName}) is removed from {instance.name || instance.id}.</p>
</ConfirmDialog>

<style>
  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: var(--s2);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
