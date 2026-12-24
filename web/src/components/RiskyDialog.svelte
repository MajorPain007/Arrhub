<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { t } from '../lib/i18n.ts';

  let { open = $bindable(false), app, names, moves, onconfirm }: { open?: boolean; app: string; names: string[]; moves: boolean; onconfirm: () => Promise<void> } = $props();
</script>

<ConfirmDialog bind:open title={t('risky.title')} label={t('risky.save')} danger {onconfirm}>
  <p>{t('risky.fields', { names: names.join(', ') })}</p>
  <p>{t('risky.text', { app })}</p>
  {#if moves}<p>{t('risky.moves', { app })}</p>{/if}
</ConfirmDialog>
