<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  let { children }: { children: Snippet } = $props();

  const report = (e: unknown) => console.error('arrhub: this page failed to render', e);
  const textOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
</script>

<svelte:boundary onerror={report}>
  {@render children()}
  {#snippet failed(error)}
    <div class="crash float" role="alert">
      <span class="art"><Icon name="alert" size={28} /></span>
      <div class="text">
        <h2>Something went wrong on this page</h2>
        <p class="dim">{textOf(error)}</p>
        <p class="dim">The header and the menu still work. Reload the page, or open another one.</p>
      </div>
      <button class="btn primary" onclick={() => location.reload()}>Reload</button>
    </div>
  {/snippet}
</svelte:boundary>

<style>
  .crash {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s4);
    max-width: 640px;
    margin: var(--s5) auto;
    padding: var(--s4);
    border-left: 4px solid var(--err);
  }

  .art {
    display: inline-flex;
    padding: var(--s3);
    border: 1px dashed var(--line3);
    border-radius: 50%;
    color: var(--err);
  }

  .text {
    flex: 1 1 240px;
    min-width: 0;
  }

  h2 {
    font-size: var(--fs-l);
  }

  p {
    margin: var(--s1) 0 0;
    overflow-wrap: anywhere;
  }
</style>
