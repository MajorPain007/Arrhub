<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import ManualImport from '../pages/ManualImport.svelte';
  import Dialog from './Dialog.svelte';
  import type { Instance } from '../lib/instances.ts';
  import type { Snippet } from 'svelte';

  let footer = $state<Snippet>();
  let folder = $state('');
  let { open = $bindable(false), instance, downloadId, item, title, ondone }: { open?: boolean; instance: Instance; downloadId?: string; item?: number; title?: string; ondone?: () => void } = $props();
</script>

<Dialog bind:open title={downloadId ? t('act.importItem', { name: title ?? '' }) : item !== undefined ? t('files.assign', { title: title ?? '' }) : folder ? `${t('wanted.manualImport')} - ${folder}` : t('import.selectFolder', { modalTitle: t('wanted.manualImport') })} wide {footer}>
  {#if open}
    <ManualImport {instance} queued={downloadId} {item} bind:footer onscan={(f) => (folder = f)} ondone={() => ((open = false), ondone?.())} />
  {/if}
</Dialog>
