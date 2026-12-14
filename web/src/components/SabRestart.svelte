<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { restartCall, sabRun } from '../lib/sab.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance, primary = false }: { instance: string; primary?: boolean } = $props();
  let open = $state(false);
</script>

<button class="btn small" class:primary onclick={() => (open = true)}>{t('sab.restart')}</button>

<ConfirmDialog bind:open title={t('sab.restartTitle')} label={t('sab.restart')} onconfirm={async () => {
    await sabRun(restartCall(instance));
    toast(t('sab.restarting'));
  }}>
  <p>{t('sab.restartText')}</p>
</ConfirmDialog>
