<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { bulkRenameCall, bulkRenamePreviewUrls, renameCounts } from '../lib/library.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { open = $bindable(false), type, instance, ids, titles }: { open?: boolean; type: ArrType; instance: string; ids: number[]; titles: Map<number, string> } = $props();
  let counts = $state<Map<number, number> | null>(null);
  let error = $state('');
  let rows = $derived([...(counts ?? [])].filter(([, n]) => n > 0));
  let total = $derived(rows.reduce((n, [, c]) => n + c, 0));

  $effect(() => {
    if (!open) return;
    counts = null;
    error = '';
    const stop = new AbortController();
    const urls = bulkRenamePreviewUrls(type, instance, ids);
    load(urls, stop.signal);
    return () => stop.abort();
  });

  async function load(urls: string[], signal: AbortSignal) {
    try {
      const found: { seriesId?: number; movieId?: number }[] = [];
      for (let at = 0; at < urls.length; at += 4) {
        const parts = await Promise.all(urls.slice(at, at + 4).map((u) => request<{ seriesId?: number; movieId?: number }[]>('GET', u, undefined, signal)));
        found.push(...parts.flat());
      }
      if (!signal.aborted) counts = renameCounts(found);
    } catch (e) {
      if (!signal.aborted) error = `The rename preview could not be loaded: ${messageOf(e)}`;
    }
  }

  async function rename() {
    if (!counts) throw new Error('The preview is not loaded yet');
    if (!rows.length) throw new Error('All files already have the right names');
    const call = bulkRenameCall(type, instance, rows.map(([id]) => id));
    await request(call.method, call.path, call.body);
    toast(`Rename of ${total} file${total === 1 ? '' : 's'} started`);
  }
</script>

<ConfirmDialog bind:open title="Rename files" label={total ? `Rename ${total} file${total === 1 ? '' : 's'}` : 'Rename'} onconfirm={rename}>
  {#if error}
    <Notice>{error}</Notice>
  {:else if !counts}
    <Skeleton rows={3} label="Loading the preview…" />
  {:else if rows.length === 0}
    <p class="dim">All files of the {ids.length} chosen titles already have the right names.</p>
  {:else}
    <p>These files will be renamed. Nothing changes until you confirm.</p>
    <ul class="renaming">
      {#each rows as [id, n] (id)}<li><span>{titles.get(id) ?? id}</span><span class="dim">{n} file{n === 1 ? '' : 's'}</span></li>{/each}
    </ul>
  {/if}
</ConfirmDialog>

<style>
  .renaming {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    max-height: 40vh;
    margin: 0 0 var(--s3);
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  .renaming li {
    display: flex;
    justify-content: space-between;
    gap: var(--s3);
  }
</style>
