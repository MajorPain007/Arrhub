<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../lib/i18n.ts';

  let { onoptions }: { onoptions?: () => void } = $props();
</script>

<th class="end">
  {#if onoptions}<button class="btn ghost row" title={t('wanted.options')} aria-label={t('wanted.options')} onclick={onoptions}><Icon name="gear" size={12} /></button>{:else}<span class="sr">{t('act.actions')}</span>{/if}
</th>
