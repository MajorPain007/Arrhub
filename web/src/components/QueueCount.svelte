<script lang="ts">
  import { queueCount } from '../lib/activity.ts';
  import { live, watchQueue } from '../lib/queue.svelte.ts';
  import { t } from '../lib/i18n.ts';

  let { id }: { id?: string } = $props();
  let n = $derived(queueCount(live.queue, id || undefined));

  $effect(() => watchQueue());
</script>

{#if n > 0}<b class="qc" role="img" aria-label={t('overview.queued', { count: n })}>{n > 99 ? '99+' : n}</b>{/if}

<style>
  .qc {
    display: inline-block;
    flex: none;
    min-width: 18px;
    margin-left: auto;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--acc);
    color: var(--on-acc);
    font-size: 11px;
    font-weight: 600;
    line-height: 18px;
    text-align: center;
  }
</style>
