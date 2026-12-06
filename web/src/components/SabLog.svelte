<script lang="ts">
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { filterRows, sabLogPath, sabRows, type SabRow } from '../lib/logs.ts';
  import { poll } from '../lib/poll.ts';
  import { clearWarningsCall, sabRun } from '../lib/sab.ts';
  import { whenText } from '../lib/system.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { id }: { id: string } = $props();
  let rows = $state<SabRow[] | null>(null);
  let term = $state('');
  let auto = $state(false);
  let error = $state('');
  let busy = $state(false);
  let clearOpen = $state(false);
  let shown = $derived(filterRows((rows ?? []).map((r) => ({ ...r, logger: r.origin })), term));

  async function load() {
    busy = true;
    try {
      rows = sabRows(await request('GET', sabLogPath(id)));
      error = '';
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function clear() {
    await sabRun(clearWarningsCall(id));
    toast('Warnings cleared');
    await load();
  }

  $effect(() => {
    if (auto) return poll(load, 5000);
    void load();
  });
</script>

<div class="bar">
  <h2>Warnings</h2>
  <div class="actions">
    <input class="input" type="search" placeholder="Search" aria-label="Search the warnings" bind:value={term} />
    <label class="check"><input type="checkbox" bind:checked={auto} /> Auto reload</label>
    <button class="btn small" disabled={busy} onclick={load}>Reload</button>
    <button class="btn small danger" disabled={busy || !rows?.length} onclick={() => (clearOpen = true)}>Clear</button>
  </div>
</div>
<p class="dim">SABnzbd gives out its warnings and errors only. The full log is not shown because SABnzbd puts parts of its API keys into it.</p>

{#if error}<Notice>Warnings could not be loaded: {error}</Notice>{/if}

{#if !rows}
  {#if !error}<Skeleton rows={4} label="Loading the warnings…" />{/if}
{:else if shown.length === 0}
  <p class="dim">No entries.</p>
{:else}
  <table class="list">
    <thead><tr><th>Time</th><th>Level</th><th>Source</th><th>Message</th></tr></thead>
    <tbody>
      {#each shown as r, n (n)}
        <tr>
          <td data-label="Time">{whenText(r.time)}</td>
          <td data-label="Level"><span class="badge" class:err={r.level === 'error'}>{r.level}</span></td>
          <td data-label="Source">{r.origin}</td>
          <td data-label="Message" class="msg">{r.message}</td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<ConfirmDialog bind:open={clearOpen} title="Clear all warnings?" label="Clear" danger onconfirm={clear}>
  <p>SABnzbd forgets the warnings and errors shown here. Its log files stay.</p>
</ConfirmDialog>

<style>
  .msg {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .check {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }
</style>
