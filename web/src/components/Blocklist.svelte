<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Notice from './Notice.svelte';
  import Toolbar from './Toolbar.svelte';
  import { segmentsOf } from '../lib/menu.ts';
  import { parseHash } from '../lib/router.ts';

  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { apiBase, blocklistPath, blocklistRemove, whenText } from '../lib/system.ts';

  type Entry = { id: number; sourceTitle: string; date: string; protocol?: string; indexer?: string; message?: string; series?: { title: string }; movie?: { title: string } };

  let { instance }: { instance: Instance } = $props();
  let base = $derived(apiBase(instance.id, instance.type));

  let items = $state<Entry[] | null>(null);
  let total = $state(0);
  let page = $state(1);
  let chosen = $state<number[]>([]);
  let error = $state('');
  let open = $state(false);

  async function load() {
    try {
      const res = await request<{ records: Entry[]; totalRecords: number }>('GET', blocklistPath(base, page));
      items = res.records;
      total = res.totalRecords;
      chosen = [];
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  async function remove() {
    const c = blocklistRemove(base, $state.snapshot(chosen));
    await request(c.method, c.path, c.body);
    toast(`${chosen.length} removed from the blocklist`);
    if (items && chosen.length === items.length && page > 1) page--;
    await load();
  }

  function toggle(id: number, on: boolean) {
    chosen = on ? [...chosen, id] : chosen.filter((x) => x !== id);
  }

  load();
  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));
</script>

<Toolbar label="Activity" {segments} />

<div class="bar">
  <h2>Blocklist</h2>
  <button class="btn danger" disabled={chosen.length === 0} onclick={() => (open = true)}>Remove selected ({chosen.length})</button>
</div>

{#if error}
  <Notice>The blocklist could not be loaded: {error}</Notice>
{:else if !items}
  <Skeleton rows={3} label="Loading the blocklist…" />
{:else if items.length === 0}
  <p class="dim">The blocklist is empty.</p>
{:else}
  <table class="list">
    <thead><tr><th><span class="sr">Select</span></th><th>Release</th><th>Title</th><th>Indexer</th><th>Date</th></tr></thead>
    <tbody>
      {#each items as e (e.id)}
        <tr>
          <td><input type="checkbox" aria-label="Select {e.sourceTitle}" checked={chosen.includes(e.id)} onchange={(ev) => toggle(e.id, ev.currentTarget.checked)} /></td>
          <td data-label="Release" class="msg">{e.sourceTitle}{#if e.message}<br /><small class="dim">{e.message}</small>{/if}</td>
          <td data-label="Title">{e.series?.title ?? e.movie?.title ?? ''}</td>
          <td data-label="Indexer">{e.indexer ?? ''}</td>
          <td data-label="Date">{whenText(e.date)}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  <div class="bar">
    <button class="btn small" disabled={page <= 1} onclick={() => ((page -= 1), load())}>Newer</button>
    <span class="dim">Page {page} of {Math.max(1, Math.ceil(total / 50))}</span>
    <button class="btn small" disabled={page * 50 >= total} onclick={() => ((page += 1), load())}>Older</button>
  </div>
{/if}

<ConfirmDialog bind:open title="Remove from the blocklist?" label="Remove" danger onconfirm={remove}>
  <p>{chosen.length} {chosen.length === 1 ? 'release is' : 'releases are'} removed from the blocklist of {instance.name || instance.id} and may be grabbed again.</p>
</ConfirmDialog>

<style>
  .msg {
    overflow-wrap: anywhere;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
