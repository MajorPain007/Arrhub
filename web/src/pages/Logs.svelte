<script lang="ts">
  import LogView from '../components/LogView.svelte';
  import Notice from '../components/Notice.svelte';
  import SabLog from '../components/SabLog.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { typeLabels, type Instance } from '../lib/instances.ts';
  import { logKind, pickInstance } from '../lib/logs.ts';

  let { instances, error }: { instances: Instance[] | null; error: string } = $props();

  const storeKey = 'arrhub.logs.instance';
  let stored = $state<string | null>(read());
  let list = $derived(instances ?? []);
  let current = $derived(list.find((i) => i.id === pickInstance(list, stored)));

  function read(): string | null {
    try {
      return localStorage.getItem(storeKey);
    } catch {
      return null;
    }
  }

  function choose(id: string) {
    stored = id;
    try {
      localStorage.setItem(storeKey, id);
    } catch {
      return;
    }
  }
</script>

{#if error}
  <Notice>Instances could not be loaded: {error}</Notice>
{:else if !instances}
  <Skeleton rows={4} />
{:else if !current}
  <p class="dim">No instances yet. Add them under Settings.</p>
{:else}
  <div class="bar">
    <label class="inline">
      <span class="dim">Instance</span>
      <select class="input" value={current.id} onchange={(e) => choose(e.currentTarget.value)}>
        {#each list as i (i.id)}<option value={i.id}>{i.name || i.id} ({typeLabels[i.type] ?? i.type})</option>{/each}
      </select>
    </label>
  </div>
  {#key current.id}
    {#if logKind(current.type) === 'arr'}
      <LogView instance={current} />
    {:else if logKind(current.type) === 'sab'}
      <SabLog id={current.id} />
    {:else}
      <p class="dim">{typeLabels[current.type] ?? current.type} has no log that arrhub can show.</p>
    {/if}
  {/key}
{/if}

<style>
  .inline {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
  }

  .inline .input {
    min-width: 0;
  }
</style>
