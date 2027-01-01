<script lang="ts">
  import type { Snippet } from 'svelte';

  let { kind = 'error', children }: { kind?: 'error' | 'info' | 'ok'; children: Snippet } = $props();
</script>

<div class="notice {kind}" role={kind === 'error' ? 'alert' : 'status'}>{@render children()}</div>

<style>
  .notice {
    margin: var(--s2) 0;
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line2);
    border-left-width: 4px;
    border-radius: var(--radius);
    background: var(--panel2);
    overflow-wrap: anywhere;
  }

  .error {
    border-left-color: var(--err);
  }

  .ok {
    border-left-color: var(--ok);
  }
</style>
