<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Icon from './Icon.svelte';
  import { dismiss, toasts } from '../lib/toast.svelte.ts';

  const pieces = Array.from({ length: 14 }, (_, n) => n);
  let box: HTMLDivElement;

  $effect(() => {
    const shown = box.matches(':popover-open');
    if (toasts.length > 0 && !shown) box.showPopover();
    if (toasts.length === 0 && shown) box.hidePopover();
  });
</script>

<div class="toasts" popover="manual" bind:this={box} role="status" aria-live="polite">
  {#each toasts as item (item.id)}
    <div class="toast">
      <span class="tick"><Icon name="check" />{#if item.burst}<span class="burst" aria-hidden="true">{#each pieces as n (n)}<i style:--n={n}></i>{/each}</span>{/if}</span>
      <span>{item.text}</span>
      {#if item.action}<button class="btn small" onclick={() => (item.action?.run(), dismiss(item.id))}>{item.action.label}</button>{/if}
      <button class="btn ghost small dismiss" aria-label={t('common.dismiss')} onclick={() => dismiss(item.id)}><Icon name="close" size={16} /></button>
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
    bottom: calc(var(--s4) + var(--safe-bottom) + var(--pill-lift, 0px));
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

  .tick {
    position: relative;
    display: inline-flex;
    animation: pop var(--dur) var(--ease-pop) backwards;
    color: var(--ok);
  }

  .burst {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 0;
    height: 0;
    pointer-events: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .burst {
      display: none;
    }
  }

  .burst i {
    --a: calc(var(--n) * 25.7deg);
    --d: calc(34px + var(--n) * 7px);
    position: absolute;
    width: 6px;
    height: 10px;
    border-radius: 1px;
    background: hsl(calc(var(--n) * 47), 85%, 62%);
    animation: fly var(--dur-confetti) var(--ease) forwards;
  }

  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.3);
    }
  }

  @keyframes fly {
    from {
      opacity: 1;
      transform: rotate(var(--a)) translateY(0);
    }
    to {
      opacity: 0;
      transform: rotate(var(--a)) translateY(calc(var(--d) * -1)) rotate(540deg);
    }
  }

  .dismiss {
    min-width: var(--tap);
    padding: 0;
  }

  :global(body:has(dialog:modal)) .dismiss {
    display: none;
  }

  .toast > span:not(.tick) {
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
