<script lang="ts">
  import QueueCount from './QueueCount.svelte';
  import type { SideLink } from '../lib/menu.ts';

  let { segments, label }: { segments: SideLink[]; label: string } = $props();
</script>

{#if segments.length > 1}
  <nav class="segment" aria-label={label}>
    {#each segments as s}
      <a href={s.href} aria-current={s.active ? 'page' : undefined}>{s.label}{#if s.queue !== undefined}<QueueCount id={s.queue} />{/if}</a>
    {/each}
  </nav>
{/if}

<style>
  .segment {
    display: inline-flex;
    flex: none;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: color-mix(in srgb, var(--txt) 7%, transparent);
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

  a :global(.qc) {
    margin-left: var(--s2);
  }
</style>
