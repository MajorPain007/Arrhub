<script lang="ts">
  import type { Snippet } from 'svelte';
  import Dismiss from './Dismiss.svelte';
  import Icon from './Icon.svelte';

  let { label, icon, align = 'right', iconly = false, active = false, children }: { label: string; icon?: 'sort' | 'filter' | 'view' | 'settings' | 'more'; align?: 'left' | 'right'; iconly?: boolean; active?: boolean; children: Snippet } = $props();
  let open = $state(false);
  let root: HTMLElement | undefined = $state();
  let button: HTMLButtonElement | undefined = $state();

  function fit(panel: HTMLElement) {
    panel.style.maxHeight = `${Math.max(160, innerHeight - panel.getBoundingClientRect().top - 96)}px`;
  }

  function picked(e: MouseEvent) {
    if (icon === 'more' && (e.target as Element).closest('button, a')) open = false;
  }
</script>

<Dismiss bind:open {root} {button} />

<div class="menu" bind:this={root}>
  <button class="btn tool" class:iconly class:wordy={!icon} bind:this={button} aria-expanded={open} title={label} onclick={() => (open = !open)}>
    {#if icon}<Icon name={icon} size={18} />{/if}<span class="label">{label}</span>{#if active}<span class="dot"></span>{/if}{#if icon !== 'more'}<span class="caret"><Icon name="caret" size={11} /></span>{/if}
  </button>
  {#if open}
    <div class="panel" class:left={align === 'left'} role="group" aria-label={label} onclickcapture={picked} {@attach fit}>{@render children()}</div>
  {/if}
</div>

<style>
  .menu {
    position: relative;
  }

  .iconly {
    width: var(--tap);
    padding: 0;
  }

  .iconly .label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .panel {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    width: min(280px, 90vw);
    overflow-y: auto;
    padding: var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel2);
    box-shadow: 0 8px 24px var(--shade);
  }

  .panel.left {
    right: auto;
    left: 0;
  }

  @media (max-width: 768px) {
    .menu {
      position: static;
    }

    .panel {
      right: var(--s4);
      left: var(--s4);
      width: auto;
    }
  }
</style>
