<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { size } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { deleteFileCall, fileRows, filesUrl, type FileRecord, type FileRow } from '../lib/files.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { open = $bindable(false), type, instance, id, season, title, ondeleted }: { open?: boolean; type: ArrType; instance: string; id: number; season?: number; title: string; ondeleted: () => void } = $props();
  let files = $state<FileRow[] | null>(null);
  let error = $state('');
  let doomed = $state<FileRow | null>(null);
  let deleting = $state(false);

  async function load() {
    try {
      files = fileRows(await request<FileRecord[]>('GET', filesUrl(type, instance, id)), season);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  $effect(() => {
    if (!open) return;
    files = null;
    error = '';
    void load();
  });

  function ask(f: FileRow) {
    doomed = f;
    deleting = true;
  }

  async function remove() {
    const call = deleteFileCall(type, instance, doomed!.id);
    try {
      await request(call.method, call.path);
    } catch (e) {
      await load();
      throw e;
    }
    toast(`${doomed!.name} was deleted`);
    await load();
    ondeleted();
  }
</script>

<Dialog bind:open title="Files · {title}" wide>
  {#if error}
    <Notice>The files could not be loaded: {error}</Notice>
  {:else if !files}
    <Skeleton rows={3} label="Loading…" />
  {:else}
    <div class="rows">
      {#each files as f (f.id)}
        <div class="row">
          <span class="name">{f.name}</span>
          <span class="badge">{f.quality}</span>
          {#if f.language}<span class="dim small">{f.language}</span>{/if}
          <span class="dim small">{size(f.size)}</span>
          <button class="btn small ghost danger" aria-label="Delete {f.name}" onclick={() => ask(f)}><Icon name="trash" size={16} /></button>
        </div>
      {:else}
        <p class="dim">No files</p>
      {/each}
    </div>
  {/if}
</Dialog>

<ConfirmDialog bind:open={deleting} title="Delete this file?" label="Delete file" danger onconfirm={remove}>
  <p class="long"><strong>{doomed?.name ?? ''}</strong></p>
  <p class="long dim">{doomed?.path ?? ''}{doomed ? ` (${size(doomed.size)})` : ''}</p>
  <p>The file will be deleted from the disk and cannot be restored. {title} stays in {instance}.</p>
</ConfirmDialog>

<style>
  .rows {
    display: flex;
    flex-direction: column;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) 0;
    border-bottom: 1px solid var(--line2);
  }

  .name {
    flex: 1 1 240px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .small {
    flex: none;
    font-size: var(--fs-s);
  }

  .long {
    overflow-wrap: anywhere;
  }
</style>
