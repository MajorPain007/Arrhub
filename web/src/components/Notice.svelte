<script lang="ts">
  import type { Snippet } from 'svelte';

  let { kind = 'error', children }: { kind?: 'error' | 'info'; children: Snippet } = $props();
</script>

<div class="notice {kind}" role={kind === 'error' ? 'alert' : 'status'}>{@render children()}</div>

<style>
  .notice {
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-left-width: 4px;
    border-radius: var(--radius);
    background: var(--panel2);
    overflow-wrap: anywhere;
  }

  .error {
    border-left-color: var(--err);
  }
</style>
