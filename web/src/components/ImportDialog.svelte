<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import ManualImport from '../pages/ManualImport.svelte';
  import Dialog from './Dialog.svelte';
  import type { Instance } from '../lib/instances.ts';
  import type { Snippet } from 'svelte';

  let footer = $state<Snippet>();
  let { open = $bindable(false), instance, downloadId, item, title, ondone }: { open?: boolean; instance: Instance; downloadId?: string; item?: number; title?: string; ondone?: () => void } = $props();
</script>

<Dialog bind:open title={downloadId ? t('act.importItem', { name: title ?? '' }) : item !== undefined ? t('files.assign', { title: title ?? '' }) : t('wanted.manualImport')} wide {footer}>
  {#if open}
    <ManualImport {instance} queued={downloadId} {item} bind:footer ondone={() => ((open = false), ondone?.())} />
  {/if}
</Dialog>
