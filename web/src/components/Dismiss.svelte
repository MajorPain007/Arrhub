<script lang="ts">
  let { open = $bindable(false), root, button }: { open?: boolean; root?: HTMLElement; button?: HTMLElement } = $props();

  function escape(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !open) return;
    open = false;
    button?.focus();
  }
</script>

<svelte:window onclick={(e) => !root?.contains(e.target as Node) && (open = false)} onkeydown={escape} />
