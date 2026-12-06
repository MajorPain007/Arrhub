<script lang="ts">
  import Icon from './Icon.svelte';
  import QueueCount from './QueueCount.svelte';
  import type { SideLink } from '../lib/menu.ts';

  let { segments, label, collapsed = false }: { segments: SideLink[]; label: string; collapsed?: boolean } = $props();
  let open = $state(false);
  let root: HTMLElement | undefined = $state();
  let button: HTMLButtonElement | undefined = $state();
  let current = $derived(segments.find((s) => s.active)?.label ?? segments[0]?.label ?? '');
  let queued = $derived(segments.find((s) => s.queue !== undefined));

  function escape(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !open) return;
    open = false;
    button?.focus();
  }
</script>

<svelte:window onclick={(e) => !root?.contains(e.target as Node) && (open = false)} onkeydown={escape} />

{#if segments.length > 1}
  <div class="wrap" bind:this={root}>
    <nav class="segment" class:ghost={collapsed} aria-label={label} aria-hidden={collapsed ? 'true' : undefined}>
      {#each segments as s (s.label)}
        <a href={s.href} tabindex={collapsed ? -1 : undefined} aria-current={s.active ? 'page' : undefined}>{s.label}{#if s.queue !== undefined}<QueueCount id={s.queue} />{/if}</a>
      {/each}
    </nav>
    {#if collapsed}
      <button class="btn pick" aria-haspopup="menu" aria-expanded={open} aria-label="{label}: {current}" onclick={() => (open = !open)}>
        <span>{current}</span>{#if queued}<QueueCount id={queued.queue} />{/if}<Icon name="chevron" size={16} />
      </button>
      {#if open}
        <div class="drop" role="menu" aria-label={label}>
          {#each segments as s (s.label)}
            <a role="menuitem" href={s.href} aria-current={s.active ? 'page' : undefined} onclick={() => (open = false)}>{s.label}{#if s.queue !== undefined}<QueueCount id={s.queue} />{/if}</a>
          {/each}
        </div>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .wrap {
    position: relative;
    display: inline-flex;
    flex: none;
  }

  .segment {
    display: inline-flex;
    flex: none;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: color-mix(in srgb, var(--txt) 7%, transparent);
  }

  .segment.ghost {
    position: absolute;
    visibility: hidden;
    pointer-events: none;
  }

  .pick {
    max-width: 120px;
  }

  .pick span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .drop {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    min-width: 160px;
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel2);
    box-shadow: 0 8px 24px var(--shade);
  }

  a {
    display: inline-flex;
    align-items: center;
    min-height: calc(var(--tap) - 8px);
    padding: 0 var(--s3);
    border-radius: calc(var(--radius) - 2px);
    color: var(--dim);
    font-size: var(--fs-m);
    font-weight: 500;
    white-space: nowrap;
    transition:
      background var(--dur-fast) var(--ease),
      color var(--dur-fast) var(--ease);
  }

  a:hover {
    color: var(--txt);
  }

  a[aria-current='page'] {
    background: color-mix(in srgb, var(--txt) 18%, transparent);
    box-shadow: var(--lg-edge);
    color: var(--txt);
  }

  a :global(.qc),
  .pick :global(.qc) {
    margin-left: var(--s2);
  }

  .drop a {
    min-height: var(--tap);
    border-radius: 4px;
  }
</style>
