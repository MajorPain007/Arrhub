<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../lib/i18n.ts';
  import { dismiss, toasts } from '../lib/toast.svelte.ts';

  let box: HTMLDivElement;

  $effect(() => {
    box.togglePopover(toasts.length > 0);
  });
</script>

<div class="toasts" popover="manual" bind:this={box} role="status" aria-live="polite">
  {#each toasts as item (item.id)}
    <div class="toast">
      <span class="tick"><Icon name="check" /></span>
      <span class="text">{item.text}</span>
      <button class="btn" aria-label={t('common.close')} onclick={() => dismiss(item.id)}><Icon name="close" /></button>
    </div>
  {/each}
</div>

<style>
  .toasts {
    position: fixed;
    inset: auto calc(var(--s4) + var(--safe-right)) calc(var(--s4) + var(--safe-bottom)) auto;
    width: min(360px, calc(100vw - 2 * var(--s4)));
    margin: 0;
    padding: 0;
    overflow: visible;
    border: 0;
    background: none;
    color: inherit;
  }

  @media (max-width: 768px) {
    .toasts {
      inset: calc(var(--s4) + var(--safe-top)) var(--s4) auto;
    }
  }

  .toast {
    display: flex;
    align-items: center;
    gap: var(--s3);
    margin-top: var(--s2);
    padding: var(--s2) var(--s2) var(--s2) var(--s3);
    border: 1px solid var(--line2);
    border-left: 4px solid var(--ok);
    border-radius: var(--radius);
    background: var(--panel2);
  }

  .tick {
    display: grid;
  }

  .text {
    flex: 1;
    overflow-wrap: anywhere;
  }

  .toast .btn {
    min-width: var(--tap);
    padding: 0;
  }
</style>
