<script lang="ts">
  import { t } from '../lib/i18n.ts';
  let { rows = 3, label }: { rows?: number; label?: string } = $props();
</script>

<div class="skeleton" role="status" aria-label={label ?? t('common.loading')}>
  {#each { length: rows } as _, i (i)}<div class="row"></div>{/each}
</div>

<style>
  .skeleton {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }

  .row {
    height: 40px;
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--panel);
    animation: pulse var(--dur-skeleton) var(--ease-soft) infinite alternate;
  }

  @keyframes pulse {
    to {
      opacity: 0.55;
    }
  }
</style>
