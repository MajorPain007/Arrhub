<script lang="ts">
  import type { Snippet } from 'svelte';

  let { label, children }: { label: string; children: Snippet } = $props();
  let height = $state(0);
</script>

<div style:height="{height}px"></div>
<div class="bulk" role="group" aria-label={label} bind:offsetHeight={height}>{@render children()}</div>

<style>
  .bulk {
    position: fixed;
    right: 0;
    bottom: 0;
    left: var(--side-open);
    z-index: 12;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    padding: 20px 20px calc(20px + var(--safe-bottom));
    background: var(--foot);
    backdrop-filter: var(--lg-filter);
  }

  .bulk > :global(strong) {
    margin-left: auto;
  }

  .bulk > :global(label) {
    display: flex;
    flex-direction: column;
    gap: 5px;
    align-self: flex-start;
    width: 150px;
    margin-right: 10px;
    font-weight: 700;
    line-height: 1.25;
  }

  .bulk > :global(label input[type='checkbox']) {
    margin: 0;
  }

  .bulk > :global(.end) {
    display: flex;
    flex-direction: column;
    gap: 14px;
    align-items: flex-end;
    margin-left: auto;
    font-weight: 700;
  }

  .bulk > :global(.end > span) {
    display: flex;
    gap: 30px;
  }

  @media (max-width: 768px) {
    .bulk {
      left: 0;
      padding: 10px 10px calc(10px + var(--safe-bottom));
    }

    .bulk > :global(label) {
      width: calc(50% - 5px);
      margin-right: 0;
    }
  }
</style>
