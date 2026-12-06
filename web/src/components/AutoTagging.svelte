<script lang="ts">
  import { closeDecision } from '../lib/dialog.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import SchemaForm from './SchemaForm.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { autoTagBase, blankAutoTag, conditionSummary, fillChoices, newCondition, type AutoTag, type Choices, type Spec } from '../lib/autotag.ts';
  import type { Instance } from '../lib/instances.ts';
  import { draftOf, fieldsFrom, type Draft, type Failure } from '../lib/schema.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance }: { instance: Instance } = $props();
  let base = $derived(autoTagBase(instance.id));
  let api = $derived(`/api/i/${instance.id}/api/v3`);

  let items = $state<AutoTag[] | null>(null);
  let tags = $state<{ id: number; label: string }[]>([]);
  let error = $state('');
  let open = $state(false);
  let editing = $state<AutoTag>(blankAutoTag());
  let drafts = $state<Draft[]>([]);
  let schemas = $state<Spec[]>([]);
  let choices = $state<Choices>({ profiles: [], roots: [], tags: [] });
  let failures = $state<Failure[]>([]);
  let message = $state('');
  let busy = $state(false);
  let start = '';
  let discardOpen = $state(false);
  let removing = $state<AutoTag | null>(null);
  let removeOpen = $state(false);

  async function load() {
    try {
      const [list, t] = await Promise.all([request<AutoTag[]>('GET', base), request<{ id: number; label: string }[]>('GET', `${api}/tag`)]);
      items = list;
      tags = t;
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  async function edit(tag: AutoTag) {
    editing = $state.snapshot(tag) as AutoTag;
    failures = [];
    message = '';
    try {
      if (!schemas.length) schemas = await request<Spec[]>('GET', `${base}/schema`);
      const [profiles, roots] = await Promise.all([request<Choices['profiles']>('GET', `${api}/qualityprofile`), request<Choices['roots']>('GET', `${api}/rootfolder`)]);
      choices = { profiles, roots, tags };
    } catch (e) {
      message = `The choices for conditions could not be loaded: ${messageOf(e)}`;
    }
    drafts = editing.specifications.map((s) => draftOf(fillChoices(s.fields, choices)));
    start = JSON.stringify(current());
    open = true;
  }

  function current(): AutoTag {
    const t = $state.snapshot(editing) as AutoTag;
    const d = $state.snapshot(drafts) as Draft[];
    return { ...t, specifications: t.specifications.map((s, i) => ({ ...s, fields: fieldsFrom(fillChoices(s.fields, choices), d[i] ?? {}).map((f, j) => ({ ...s.fields[j], value: f.value })) })) };
  }

  function addCondition(implementation: string) {
    const schema = schemas.find((s) => s.implementation === implementation);
    if (!schema) return;
    const spec = newCondition($state.snapshot(schema) as Spec);
    editing.specifications.push(spec);
    drafts.push(draftOf(fillChoices(spec.fields, choices)));
  }

  function removeCondition(i: number) {
    editing.specifications.splice(i, 1);
    drafts.splice(i, 1);
  }

  function toggleTag(id: number, on: boolean) {
    editing.tags = on ? [...editing.tags, id] : editing.tags.filter((t) => t !== id);
  }

  async function save() {
    busy = true;
    try {
      const t = current();
      if (t.id) await request('PUT', `${base}/${t.id}`, t);
      else await request('POST', base, t);
      open = false;
      toast(`${t.name} saved`);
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

  const tagName = (id: number) => tags.find((t) => t.id === id)?.label ?? String(id);
</script>

<div class="bar">
  <h3>Auto Tagging</h3>
  <button class="btn primary" aria-label="Add to Auto Tagging" onclick={() => edit(blankAutoTag())}>Add</button>
</div>

{#if error}
  <Notice>Auto Tagging could not be loaded: {error}</Notice>
{:else if !items}
  <Skeleton rows={2} label="Loading Auto Tagging…" />
{:else if items.length === 0}
  <p class="dim">Nothing set up yet.</p>
{:else}
  <table class="list">
    <thead><tr><th>Name</th><th>Tags</th><th>Conditions</th><th class="end"><span class="sr">Actions</span></th></tr></thead>
    <tbody>
      {#each items as t (t.id)}
        <tr>
          <td data-label="Name">{t.name}</td>
          <td data-label="Tags">{#each t.tags as id (id)}<span class="badge">{tagName(id)}</span> {/each}</td>
          <td data-label="Conditions">{t.specifications.map(conditionSummary).join(', ')}</td>
          <td class="end">
            <button class="btn small" onclick={() => edit(t)}>Edit</button>
            <button class="btn small danger" onclick={() => ((removing = t), (removeOpen = true))}>Delete</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<Dialog bind:open title={editing.id ? `Edit ${editing.name}` : 'Add Auto Tag'} {busy} onrequestclose={cancel}>
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    <label class="field"><span>Name</span><input class="input" bind:value={editing.name} /></label>
    <label class="check"><input type="checkbox" bind:checked={editing.removeTagsAutomatically} /> Remove tags automatically if conditions are not met</label>
    <div class="field">
      <span>Tags</span>
      <div class="tags" role="group" aria-label="Tags">
        {#each tags as t (t.id)}
          <label class="check"><input type="checkbox" checked={editing.tags.includes(t.id)} onchange={(e) => toggleTag(t.id, e.currentTarget.checked)} /> {t.label}</label>
        {:else}
          <small class="dim">No tags yet.</small>
        {/each}
      </div>
    </div>
    <h3>Conditions</h3>
    {#each editing.specifications as s, i (i)}
      <fieldset>
        <legend>{s.implementationName}</legend>
        <label class="field"><span>Name</span><input class="input" bind:value={s.name} /></label>
        <label class="check"><input type="checkbox" bind:checked={s.negate} /> Negate: the condition applies when this {s.implementationName} does not match</label>
        <label class="check"><input type="checkbox" bind:checked={s.required} /> Required: this {s.implementationName} must match, otherwise a single match of any condition is enough</label>
        <SchemaForm fields={fillChoices(s.fields, choices)} draft={drafts[i]} failures={[]} original={instance.url} loadOptions={async () => []} />
        <button type="button" class="btn small danger" onclick={() => removeCondition(i)}>Remove condition</button>
      </fieldset>
    {:else}
      <p class="dim">No conditions yet.</p>
    {/each}
    <label class="field">
      <span>Add condition</span>
      <select class="input" value="" onchange={(e) => (addCondition(e.currentTarget.value), (e.currentTarget.value = ''))}>
        <option value="">Choose…</option>
        {#each schemas as s (s.implementation)}<option value={s.implementation}>{s.implementationName}</option>{/each}
      </select>
    </label>
    {#each failures as f, i (i)}<Notice kind={f.isWarning ? 'info' : 'error'}>{f.errorMessage}</Notice>{/each}
    {#if message}<Notice>{message}</Notice>{/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={cancel}>Cancel</button>
      <button class="btn primary" disabled={busy}>Save</button>
    </div>
  </form>
</Dialog>

<ConfirmDialog bind:open={discardOpen} title="Discard changes?" label="Discard" danger onconfirm={async () => void (open = false)}>
  <p>The changes are not saved.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={removeOpen} title="Delete {removing?.name}?" label="Delete" danger onconfirm={remove}>
  <p>The auto tag is removed from {instance.name || instance.id}. Tags that it set stay.</p>
</ConfirmDialog>

<style>
  h3 {
    margin: var(--s4) 0 var(--s2);
    font-size: var(--fs-m);
  }

  .bar {
    margin-top: var(--s5);
  }

  .bar h3 {
    flex: 1;
    margin: 0;
  }

  fieldset {
    margin: 0 0 var(--s3);
    padding: var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }

  legend {
    padding: 0 var(--s2);
    font-weight: 600;
  }

  .tags {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 0 var(--s3);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
