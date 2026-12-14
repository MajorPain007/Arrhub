<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { messageOf } from '../lib/api.ts';
  import { reportError } from '../lib/clientlog.ts';

  let { children, small = false }: { children: Snippet; small?: boolean } = $props();

  function report(e: unknown) {
    console.error('arrhub: this part failed to render', e);
    reportError('guard', e);
  }
</script>

<svelte:boundary onerror={report}>
  {@render children()}
  {#snippet failed(error)}
    {#if small}
      <span class="crash small" role="alert" aria-label={t('guard.title')} title={messageOf(error)}><Icon name="alert" size={16} /></span>
    {:else}
      <div class="crash" role="alert">
        <span class="art"><Icon name="alert" size={20} /></span>
        <div class="text">
          <strong>{t('guard.title')}</strong>
          <p class="dim">{messageOf(error)}</p>
          <p class="dim">{t('guard.text')}</p>
        </div>
        <button class="btn small" onclick={() => location.reload()}>{t('guard.reload')}</button>
      </div>
    {/if}
  {/snippet}
</svelte:boundary>

<style>
  .crash {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--s2) var(--s3);
    min-width: 0;
    max-width: 640px;
    padding: var(--s3);
    border: 1px solid var(--line2);
    border-left: 4px solid var(--err);
    border-radius: var(--radius);
    background: var(--glass);
    font-size: var(--fs-s);
  }

  .crash.small {
    display: inline-flex;
    padding: 0;
    border: 0;
    background: none;
    color: var(--err);
  }

  .art {
    display: inline-flex;
    color: var(--err);
  }

  .text {
    flex: 1 1 160px;
    min-width: 0;
  }

  p {
    margin: var(--s1) 0 0;
    overflow-wrap: anywhere;
  }
</style>
