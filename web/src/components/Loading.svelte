<script lang="ts">
  import { t } from '../lib/i18n.ts';
  let { label }: { label?: string } = $props();
</script>

<div class="loading" role="status"><span class="spinner"></span>{label ?? t('common.loading')}</div>

<style>
  .loading {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 0;
    color: var(--dim);
  }

  .spinner {
    width: 16px;
    height: 16px;
    border: 2px solid var(--line);
    border-top-color: var(--acc);
    border-radius: 50%;
    animation: spin var(--dur-spin) linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
