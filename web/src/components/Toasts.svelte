<script lang="ts">
  import Icon from './Icon.svelte';
  import { dismiss, toasts } from '../lib/toast.svelte.ts';

  let box: HTMLDivElement;

  $effect(() => {
    const shown = box.matches(':popover-open');
    if (toasts.length > 0 && !shown) box.showPopover();
    if (toasts.length === 0 && shown) box.hidePopover();
  });
</script>

<div class="toasts" popover="manual" bind:this={box} role="status" aria-live="polite">
  {#each toasts as t (t.id)}
    <div class="toast">
      <Icon name="check" />
      <span>{t.text}</span>
      <button class="btn ghost small dismiss" aria-label="Dismiss" onclick={() => dismiss(t.id)}><Icon name="close" size={16} /></button>
    </div>
  {/each}
</div>

<style>
  .toasts {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0;
    border: 0;
    overflow: visible;
    background: none;
    color: inherit;
    right: calc(var(--s4) + var(--safe-right));
    bottom: calc(var(--s4) + var(--safe-bottom));
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    width: min(360px, calc(100vw - 2 * var(--s4)));
    pointer-events: none;
  }

  .toast {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--s2) var(--s2) var(--s3);
    border: 1px solid var(--line);
    border-left: 4px solid var(--ok);
    border-radius: var(--radius);
    background: var(--panel2);
    box-shadow: 0 8px 24px var(--shade);
    pointer-events: auto;
    animation: enter var(--dur-fast) var(--ease);
  }

  .dismiss {
    min-width: var(--tap);
    padding: 0;
  }

  :global(body:has(dialog:modal)) .dismiss {
    display: none;
  }

  .toast span {
    flex: 1;
    overflow-wrap: anywhere;
  }

  @keyframes enter {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }

  @media (max-width: 768px) {
    .toasts {
      top: calc(var(--s4) + var(--safe-top));
      bottom: auto;
      right: calc(var(--s4) + var(--safe-right));
      left: calc(var(--s4) + var(--safe-left));
      width: auto;
    }
  }
</style>
