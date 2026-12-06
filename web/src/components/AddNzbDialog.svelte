<script lang="ts">
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { sabCategories } from '../lib/activity.ts';
  import { addedProblem, addFileCall, addUrlCall, nzbFileProblem, nzbPriorities } from '../lib/sab.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { open = $bindable(false), instance, onadded }: { open?: boolean; instance: string; onadded: () => void } = $props();
  let mode = $state<'url' | 'file'>('url');
  let url = $state('');
  let files = $state<FileList | null>(null);
  let name = $state('');
  let category = $state('*');
  let priority = $state('-100');
  let categories = $state<string[]>([]);
  let error = $state('');
  let busy = $state(false);
  let file = $derived(files?.[0]);
  let problem = $derived(mode === 'file' && file ? nzbFileProblem(file) : '');
  let ready = $derived(!problem && (mode === 'url' ? url.trim() !== '' : !!file));

  $effect(() => {
    if (!open) return;
    url = '';
    files = null;
    name = '';
    error = '';
    request<{ categories?: string[] }>('GET', sabCategories(instance).path)
      .then((a) => (categories = a.categories ?? []))
      .catch((e) => (error = `The categories could not be loaded: ${messageOf(e)}`));
  });

  async function add() {
    busy = true;
    error = '';
    try {
      const options = { name: name.trim(), category: category === '*' ? '' : category, priority: priority === '-100' ? '' : priority };
      const call = mode === 'url' ? addUrlCall(instance, url, options) : addFileCall(instance, file!, file!.name, options);
      const bad = addedProblem(await request(call.method, call.path, call.body));
      if (bad) throw new Error(bad);
      open = false;
      toast('NZB added');
      onadded();
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }
</script>

<Dialog bind:open title="Add NZB" {busy}>
  <form onsubmit={(e) => (e.preventDefault(), add())} novalidate>
    <div class="modes" role="group" aria-label="Source">
      <button type="button" class="btn small" class:active={mode === 'url'} aria-pressed={mode === 'url'} onclick={() => (mode = 'url')}>URL</button>
      <button type="button" class="btn small" class:active={mode === 'file'} aria-pressed={mode === 'file'} onclick={() => (mode = 'file')}>File</button>
    </div>
    {#if mode === 'url'}
      <div class="field">
        <label for="nzb-url">NZB URL</label>
        <input id="nzb-url" class="input" type="url" placeholder="https://…" bind:value={url} autocomplete="off" spellcheck="false" />
      </div>
    {:else}
      <div class="field">
        <label for="nzb-file">NZB file</label>
        <input id="nzb-file" class="input" type="file" accept=".nzb,.zip,.gz,.bz2,.rar,.7z" bind:files />
        <small class="dim">Up to 10 MB.</small>
        {#if problem}<small class="error">{problem}</small>{/if}
      </div>
    {/if}
    <div class="field">
      <label for="nzb-name">Name</label>
      <input id="nzb-name" class="input" bind:value={name} placeholder="Optional" autocomplete="off" />
    </div>
    <div class="field">
      <label for="nzb-cat">Category</label>
      <select id="nzb-cat" class="input" bind:value={category}>
        {#each categories as c (c)}<option value={c}>{c === '*' ? 'Default (*)' : c}</option>{/each}
      </select>
    </div>
    <div class="field">
      <label for="nzb-prio">Priority</label>
      <select id="nzb-prio" class="input" bind:value={priority}>
        {#each nzbPriorities as p (p.value)}<option value={p.value}>{p.name}</option>{/each}
      </select>
    </div>
    {#if error}<Notice>{error}</Notice>{/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>Cancel</button>
      <button class="btn primary" disabled={busy || !ready}>{busy ? 'Adding…' : 'Add NZB'}</button>
    </div>
  </form>
</Dialog>

<style>
  .modes {
    display: flex;
    gap: var(--s2);
    margin-bottom: var(--s3);
  }

  .error {
    color: var(--err);
  }

  .btn.active {
    border-color: var(--acc);
  }
</style>
