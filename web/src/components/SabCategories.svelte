<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { categoryCall, categoryDraftOf, categoryLocked, categoryPriorities, deleteCall, listOf, processing, sabRun, scriptsCall, sectionCall, type CategoryDraft } from '../lib/sab.ts';
  import { toast } from '../lib/toast.svelte.ts';

  type Category = Record<string, unknown>;

  let { instance }: { instance: string } = $props();
  let items = $state<Category[] | null>(null);
  let scripts = $state<string[]>([]);
  let error = $state('');
  let open = $state(false);
  let name = $state('');
  let draft = $state<CategoryDraft>(categoryDraftOf());
  let message = $state('');
  let busy = $state(false);
  let removing = $state<Category | null>(null);
  let removeOpen = $state(false);

  async function load() {
    try {
      items = listOf(await sabRun(sectionCall(instance, 'categories')), 'categories');
      scripts = (await request<{ scripts?: string[] }>('GET', scriptsCall(instance).path)).scripts ?? [];
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  const label = (list: { value: string; name: string }[], v: unknown) => list.find((o) => o.value === String(v))?.name ?? String(v);

  function edit(c?: Category) {
    name = c ? String(c.name) : '';
    draft = categoryDraftOf(c);
    message = '';
    open = true;
  }

  async function save() {
    busy = true;
    message = '';
    try {
      await sabRun(categoryCall(instance, $state.snapshot(draft), name));
      open = false;
      toast('Category saved');
      await load();
    } catch (e) {
      message = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function remove() {
    await sabRun(deleteCall(instance, 'categories', String(removing!.name)));
    toast(`${removing!.name} deleted`);
    await load();
  }
</script>

<div class="bar">
  <h2>Categories</h2>
  <button class="btn primary" onclick={() => edit()}>Add Category</button>
</div>

{#if error}
  <Notice>Categories could not be loaded: {error}</Notice>
{:else if !items}
  <Skeleton rows={3} label="Loading Categories…" />
{:else}
  <table class="list">
    <thead><tr><th>Category</th><th>Processing</th><th>Script</th><th>Folder</th><th>Priority</th><th class="end"><span class="sr">Actions</span></th></tr></thead>
    <tbody>
      {#each items as c (c.name)}
        <tr>
          <td data-label="Category">{c.name === '*' ? 'Default (*)' : c.name}</td>
          <td data-label="Processing">{label(processing, c.pp)}</td>
          <td data-label="Script">{c.script}</td>
          <td data-label="Folder">{c.dir || '–'}</td>
          <td data-label="Priority">{label(categoryPriorities, c.priority)}</td>
          <td class="end">
            <button class="btn small" onclick={() => edit(c)}>Edit</button>
            {#if !categoryLocked(String(c.name))}<button class="btn small danger" onclick={() => ((removing = c), (removeOpen = true))}>Delete</button>{/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<Dialog bind:open title={name ? `Edit ${name}` : 'Add Category'} {busy}>
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    <div class="field"><label for="cat-name">Name</label><input id="cat-name" class="input" bind:value={draft.name} disabled={!!name} autocomplete="off" autocapitalize="none" spellcheck="false" /></div>
    <div class="field">
      <label for="cat-pp">Processing</label>
      <select id="cat-pp" class="input" bind:value={draft.pp}>{#each processing as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select>
    </div>
    <div class="field">
      <label for="cat-script">Script</label>
      <select id="cat-script" class="input" bind:value={draft.script}>
        {#each ['Default', ...scripts.filter((s) => s !== 'Default')] as s (s)}<option value={s}>{s}</option>{/each}
      </select>
    </div>
    <div class="field"><label for="cat-dir">Folder/Path</label><input id="cat-dir" class="input" bind:value={draft.dir} autocapitalize="none" spellcheck="false" /><small class="dim">Relative to the completed download folder.</small></div>
    <div class="field">
      <label for="cat-priority">Priority</label>
      <select id="cat-priority" class="input" bind:value={draft.priority}>{#each categoryPriorities as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select>
    </div>
    <div class="field"><label for="cat-newzbin">Indexer categories/groups</label><input id="cat-newzbin" class="input" bind:value={draft.newzbin} autocapitalize="none" spellcheck="false" /></div>
    {#if message}<Notice>{message}</Notice>{/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>Cancel</button>
      <button class="btn primary" disabled={busy || !draft.name.trim()}>Save</button>
    </div>
  </form>
</Dialog>

<ConfirmDialog bind:open={removeOpen} title="Delete {removing?.name}?" label="Delete" danger onconfirm={remove}>
  <p>The category is removed from SABnzbd. Downloads in it move to the default category.</p>
</ConfirmDialog>
