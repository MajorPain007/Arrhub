<script lang="ts">
  import type { Snippet } from 'svelte';
  import Dismiss from './Dismiss.svelte';

  let { label, title, trigger, children }: { label?: string; title?: string; trigger: Snippet; children: Snippet } = $props();
  let open = $state(false);
  let hovered = false;
  let root: HTMLElement | undefined = $state();
  let button: HTMLButtonElement | undefined = $state();

  function place(bubble: HTMLElement) {
    bubble.showPopover();
    const at = button!.getBoundingClientRect();
    const { width, height } = bubble.getBoundingClientRect();
    const below = at.bottom + 10 + height <= innerHeight || at.top - 10 < height;
    bubble.classList.toggle('above', !below);
    bubble.style.left = `${Math.max(8, Math.min(at.left + at.width / 2 - width / 2, innerWidth - width - 8))}px`;
    bubble.style.top = `${below ? at.bottom + 10 : at.top - 10 - height}px`;
  }

  function hover(e: PointerEvent, on: boolean) {
    if (e.pointerType === 'mouse') open = hovered = on;
  }
</script>

<Dismiss bind:open {root} {button} />
<svelte:window onscrollcapture={(e) => !root?.contains(e.target as Node) && (open = false)} />

<span class="pop" role="presentation" bind:this={root} onpointerenter={(e) => hover(e, true)} onpointerleave={(e) => hover(e, false)}>
  <button type="button" bind:this={button} aria-expanded={open} aria-label={label} onclick={() => (open = hovered || !open)}>{@render trigger()}</button>
  {#if open}<span class="bubble" role="group" aria-label={title} popover="manual" use:place>{#if title}<strong>{title}</strong>{/if}<span class="in">{@render children()}</span></span>{/if}
</span>

<style>
  .pop {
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
    position: fixed;
    inset: auto;
    width: max-content;
    max-width: min(400px, 80vw);
    margin: 0;
    padding: 0;
    overflow: visible;
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--panel2);
    box-shadow: 0 5px 10px var(--shade);
    color: var(--txt);
    font-size: var(--fs);
    font-weight: 400;
    line-height: 1.5;
    text-align: left;
    white-space: normal;
  }

  .bubble::before {
    position: absolute;
    right: 0;
    bottom: 100%;
    left: 0;
    height: 11px;
    content: '';
  }

  .bubble:global(.above)::before {
    top: 100%;
    bottom: auto;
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

  .in :global(dl) {
    display: grid;
    grid-template-columns: auto auto;
    gap: 3px 20px;
    margin: 0;
  }

  .in :global(dt) {
    font-weight: 700;
  }

  .in :global(dd) {
    margin: 0;
  }
</style>
