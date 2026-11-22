<script lang="ts">
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { toast } from '../lib/toast.svelte.ts';

  type Def = { id: number; title: string; minSize: number | string | null; preferredSize: number | string | null; maxSize: number | string | null };

  let { instance, dirty = $bindable(false) }: { instance: Instance; dirty?: boolean } = $props();
  let base = $derived(`/api/i/${instance.id}/api/v3/qualitydefinition`);

  let items = $state<Def[] | null>(null);
  let start = $state('');
  let error = $state('');
  let message = $state('');
  let busy = $state(false);

  async function load() {
    try {
      items = await request<Def[]>('GET', base);
      start = JSON.stringify(items);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  $effect(() => {
    dirty = items !== null && JSON.stringify(items) !== start;
  });

  const number = (v: unknown) => (v === '' || v === null ? null : Number(v));

  async function save() {
    if (!items) return;
    const was = JSON.parse(start) as Def[];
    const changed = $state
      .snapshot(items)
      .filter((d, i) => JSON.stringify(d) !== JSON.stringify(was[i]))
      .map((d) => ({ ...d, minSize: number(d.minSize), preferredSize: number(d.preferredSize), maxSize: number(d.maxSize) }));
    busy = true;
    try {
      await request('PUT', `${base}/update`, changed);
      toast('Quality sizes saved');
      message = '';
      await load();
    } catch (e) {
      message = messageOf(e);
    } finally {
      busy = false;
    }
  }
</script>

<div class="bar"><h2>Quality</h2></div>
<p class="dim">Size limits in MB per minute of running time.</p>

{#if error}
  <Notice>Quality sizes could not be loaded: {error}</Notice>
{:else if !items}
  <Skeleton rows={5} label="Loading quality sizes…" />
{:else}
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    <table class="list">
      <thead><tr><th>Quality</th><th>Min</th><th>Preferred</th><th>Max</th></tr></thead>
      <tbody>
        {#each items as d (d.id)}
          <tr>
            <td data-label="Quality">{d.title}</td>
            <td data-label="Min"><input class="input" type="number" step="any" aria-label="{d.title} minimum" bind:value={d.minSize} /></td>
            <td data-label="Preferred"><input class="input" type="number" step="any" aria-label="{d.title} preferred" bind:value={d.preferredSize} /></td>
            <td data-label="Max"><input class="input" type="number" step="any" aria-label="{d.title} maximum" placeholder="No limit" bind:value={d.maxSize} /></td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if message}<Notice>{message}</Notice>{/if}
    <div class="actions"><button class="btn primary" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save'}</button></div>
  </form>
{/if}
