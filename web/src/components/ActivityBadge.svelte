<script lang="ts">
  import { badgeText } from '../lib/activity.ts';
  import { live, watchQueue } from '../lib/queue.svelte.ts';
  import { hrefFor } from '../lib/router.ts';

  let text = $derived(live.queue && !live.error ? badgeText(live.queue) : '');

  $effect(() => watchQueue());
</script>

{#if text}
  <a class="activity" href={hrefFor({ page: 'activity' })} title="Downloads running now">{text}</a>
{/if}

<style>
  .activity {
    padding: var(--s1) var(--s3);
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--panel2);
    color: var(--acc);
    font-size: var(--fs-s);
    white-space: nowrap;
  }

  .activity:hover {
    background: var(--hover);
  }
</style>
