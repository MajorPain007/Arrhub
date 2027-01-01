<script lang="ts">
  import { t } from '../lib/i18n.ts';
</script>

<div class="loading" role="status"><span></span>{t('common.loading')}</div>

<style>
  .loading {
    display: flex;
    align-items: center;
    gap: var(--s2);
    padding: var(--s3) 0;
    color: var(--dim);
  }

  span {
    width: 16px;
    height: 16px;
    border: 2px solid var(--line);
    border-top-color: var(--acc);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
