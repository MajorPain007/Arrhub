<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import ManualImport from '../pages/ManualImport.svelte';
  import Dialog from './Dialog.svelte';
  import type { Instance } from '../lib/instances.ts';

  let { open = $bindable(false), instance, downloadId, title, ondone }: { open?: boolean; instance: Instance; downloadId: string; title: string; ondone: () => void } = $props();
</script>

<Dialog bind:open title={t('act.importItem', { name: title })} wide>
  <ManualImport {instance} fixed={{ downloadId }} ondone={() => ((open = false), ondone())} />
</Dialog>
