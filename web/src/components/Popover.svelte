<script lang="ts">
  import type { Snippet } from 'svelte';
  import Dismiss from './Dismiss.svelte';

  let { label, title, trigger, children }: { label: string; title: string; trigger: Snippet; children: Snippet } = $props();
  let open = $state(false);
  let root: HTMLElement | undefined = $state();
  let button: HTMLButtonElement | undefined = $state();
</script>

<Dismiss bind:open {root} {button} />

<span class="pop" bind:this={root}>
  <button type="button" bind:this={button} aria-expanded={open} aria-label={label} title={label} onclick={() => (open = !open)}>{@render trigger()}</button>
  {#if open}<span class="bubble" role="group" aria-label={title}><strong>{title}</strong><span class="in">{@render children()}</span></span>{/if}
</span>

<style>
  .pop {
    position: relative;
    display: inline-flex;
  }

  button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .bubble {
    position: absolute;
    top: calc(100% + 10px);
    left: 50%;
    z-index: 5;
    width: max-content;
    max-width: min(400px, 80vw);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--panel2);
    box-shadow: 0 5px 10px var(--shade);
    color: var(--txt);
    font-size: var(--fs);
    font-weight: 400;
    transform: translateX(-50%);
  }

  strong {
    display: block;
    padding: 10px 20px;
    border-bottom: 1px solid var(--line2);
  }

  .in {
    display: flex;
    flex-wrap: wrap;
    gap: 5px 10px;
    max-height: 40vh;
    overflow-y: auto;
    padding: 10px;
  }
</style>
