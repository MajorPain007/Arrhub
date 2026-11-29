<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import Segment from './Segment.svelte';
  import { dock } from '../lib/dock.svelte.ts';
  import type { SideLink } from '../lib/menu.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { fitCount, roomFor } from '../lib/toolbar.ts';

  type Action = { label: string; icon: 'refresh' | 'rss' | 'search' | 'select' | 'check'; onclick: () => void; pressed?: boolean; disabled?: boolean };

  let { label, segments = [], actions = [], phone = false, children }: { label: string; segments?: SideLink[]; actions?: Action[]; phone?: boolean; children?: Snippet } = $props();

  function place(node: HTMLElement, into: HTMLElement | null) {
    into?.append(node);
    return { update: (next: HTMLElement | null) => next?.append(node), destroy: () => node.remove() };
  }

  let bar: HTMLElement | undefined = $state();
  let seg: HTMLElement | undefined = $state();
  let trail: HTMLElement | undefined = $state();
  let fit = $state(Number.MAX_SAFE_INTEGER);
  let shown = $derived(actions.slice(0, fit));
  let rest = $derived(actions.slice(fit));

  function measure() {
    if (!bar || !trail) return;
    const cs = getComputedStyle(bar);
    const tap = parseFloat(cs.getPropertyValue('--tap')) || 34;
    const gap = parseFloat(cs.columnGap) || 8;
    const room = roomFor(bar.clientWidth, parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), seg?.offsetWidth ?? 0, trail.offsetWidth, gap);
    fit = fitCount(
      actions.map(() => tap),
      room,
      gap,
      tap,
    );
  }

  $effect(() => {
    if (narrow.on) return;
    untrack(() => dock.tools++);
    return () => untrack(() => dock.tools--);
  });

  $effect(() => {
    void actions.length;
    void segments.length;
    measure();
    if (!bar) return;
    const watch = new ResizeObserver(measure);
    watch.observe(bar);
    return () => watch.disconnect();
  });
</script>

{#key narrow.on}
<div class="toolbar" class:docked={!narrow.on} class:quiet={!phone && actions.length === 0 && !children} role="toolbar" aria-label={label} bind:this={bar} use:place={narrow.on ? null : dock.slot}>
  <div class="lead">
    <span class="segments" class:phone bind:this={seg}><Segment {segments} label="{label} sections" /></span>
    {#each shown as a (a.label)}
      <button class="btn tool ghost" class:on={a.pressed} title={a.label} aria-label={a.label} aria-pressed={a.pressed} disabled={a.disabled} onclick={a.onclick}><Icon name={a.icon} size={18} /></button>
    {/each}
    {#if rest.length}
      <Menu label="More" icon="more" align="left" iconly>
        {#each rest as a (a.label)}
          <button class="btn" class:primary={a.pressed} aria-pressed={a.pressed} disabled={a.disabled} onclick={a.onclick}><Icon name={a.icon} size={18} />{a.label}</button>
        {/each}
      </Menu>
    {/if}
  </div>
  <div class="trail" bind:this={trail}>{@render children?.()}</div>
</div>
{/key}

<style>
  .toolbar {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    margin: calc(var(--s4) * -1) calc((var(--s4) + var(--safe-right)) * -1) var(--s3) calc((var(--s4) + var(--safe-left)) * -1);
    padding: var(--s2) var(--s3);
  }

  .toolbar.docked {
    flex: 1 1 0;
    min-width: 0;
    margin: 0;
    padding: 0;
  }

  .lead,
  .trail {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--s2);
  }

  .tool {
    width: var(--tap);
    min-width: var(--tap);
    padding: 0;
  }

  .tool.on {
    background: color-mix(in srgb, var(--acc) 30%, transparent);
    color: var(--txt);
  }

  @media (max-width: 768px) {
    .toolbar {
      position: sticky;
      top: calc(var(--s4) * -1);
      z-index: 6;
      height: calc(var(--tap) + var(--s2));
      border: 1px solid var(--line2);
      border-radius: var(--float-radius);
      background: var(--glass);
      backdrop-filter: var(--lg-filter);
      box-shadow: var(--lg-edge);
      background-image: var(--lg-shine);
    }

    .toolbar.quiet {
      display: none;
    }

    .segments:not(.phone) {
      display: none;
    }
  }
</style>
