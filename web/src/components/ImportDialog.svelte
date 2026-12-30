<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import ManualImport from '../pages/ManualImport.svelte';
  import Dialog from './Dialog.svelte';
  import type { Instance } from '../lib/instances.ts';
  import type { Snippet } from 'svelte';

  let footer = $state<Snippet>();
  let folder = $state('');
  let { open = $bindable(false), instance, downloadId, item, season, title, ondone }: { open?: boolean; instance: Instance; downloadId?: string; item?: number; season?: number; title?: string; ondone?: () => void } = $props();
  let modal = $derived(item === undefined ? t('wanted.manualImport') : t(instance.type === 'sonarr' ? 'detail.manageEpisodes' : 'manual.manageFiles'));

  $effect(() => {
    if (open) folder = '';
  });
</script>

<Dialog bind:open title={title || folder ? `${modal} - ${title || folder}` : t('import.selectFolder', { modalTitle: modal })} wide {footer}>
  <ManualImport {instance} queued={downloadId} {item} {season} {modal} bind:footer onscan={(f) => (folder = f)} onclose={() => (open = false)} {ondone} />
</Dialog>
