<script lang="ts">
  import { safeLink } from '../lib/url.ts';

  let { href, text }: { href: string; text: string } = $props();
  let safe = $derived(safeLink(href));
</script>

{#if safe}<a href={safe} target="_blank" rel="noopener noreferrer">{text}</a>{:else}{text}{/if}
