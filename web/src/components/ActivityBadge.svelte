<script lang="ts">
  import { badgeCount, badgeText } from '../lib/activity.ts';
  import { live, watchQueue } from '../lib/queue.svelte.ts';
  import { hrefFor } from '../lib/router.ts';
  import { t } from '../lib/i18n.ts';

  let { tight = false, tiny = false }: { tight?: boolean; tiny?: boolean } = $props();
  let text = $derived(live.queue && !live.error ? badgeText(live.queue) : '');

  $effect(() => watchQueue());
</script>

{#if text}
  <a class="activity" class:tight class:tiny href={hrefFor({ page: 'activity' })} title={tiny ? text : t('activity.badgeTitle')} aria-label={text}><i class="pulse"></i><span>{tiny && live.queue ? badgeCount(live.queue) : text}</span></a>
{/if}

<style>
  .activity {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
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

  .pulse {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--acc);
    animation: beat var(--dur-pulse) var(--ease-soft) infinite;
  }

  @media (max-width: 768px) {
    .activity {
      flex: 0 1 auto;
      min-width: 0;
      max-width: 112px;
    }

    .activity span {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  @container bar (max-width: 700px) {
    .activity {
      flex: 0 1 auto;
      min-width: 0;
      max-width: 112px;
    }

    .activity span {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .activity.tight {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 112px;
  }

  .activity.tiny {
    gap: var(--s1);
    max-width: none;
    padding: var(--s1) var(--s2);
  }

  .tight span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  @keyframes beat {
    50% {
      opacity: 0.35;
      transform: scale(1.4);
    }
  }
</style>
