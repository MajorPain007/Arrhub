<script lang="ts">
  import Dismiss from './Dismiss.svelte';
  import Icon from './Icon.svelte';

  let { label, options, value = $bindable() }: { label: string; options: { id: number; name?: string; sub?: boolean }[]; value: number[] } = $props();
  let open = $state(false);
  let root: HTMLElement | undefined = $state();
  let button: HTMLButtonElement | undefined = $state();
  let names = $derived(options.filter((o) => value.includes(o.id)).map((o) => o.name));
</script>

<Dismiss bind:open {root} {button} />

<div class="multi" bind:this={root}>
  <button type="button" class="input" bind:this={button} aria-expanded={open} aria-label={label} onclick={() => (open = !open)}><span>{names.join(', ')}</span><Icon name="caret" size={14} /></button>
  {#if open}
    <div class="choices" role="group" aria-label={label}>
      {#each options as o (o.id)}<label class:sub={o.sub}><input type="checkbox" value={o.id} bind:group={value} /> {o.name}</label>{/each}
    </div>
  {/if}
</div>

<style>
  .multi {
    position: relative;
    font-weight: 400;
  }

  button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 35px;
    padding: 6px 16px;
    cursor: pointer;
  }

  button span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .choices {
    position: absolute;
    right: 0;
    bottom: calc(100% + 2px);
    left: 0;
    max-height: 50vh;
    overflow-y: auto;
    border: 1px solid var(--line2);
    border-radius: 4px;
    background: var(--panel2);
  }

  label {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 5px 10px;
  }

  label:hover {
    background: var(--hover);
  }

  .sub {
    padding-left: 30px;
  }
</style>
