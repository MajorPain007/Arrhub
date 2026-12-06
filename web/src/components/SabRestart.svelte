<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { restartCall, sabRun } from '../lib/sab.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance, primary = false }: { instance: string; primary?: boolean } = $props();
  let open = $state(false);
</script>

<button class="btn small" class:primary onclick={() => (open = true)}>Restart</button>

<ConfirmDialog bind:open title="Restart SABnzbd?" label="Restart" onconfirm={async () => {
    await sabRun(restartCall(instance));
    toast('SABnzbd is restarting, this takes a few seconds');
  }}>
  <p>SABnzbd stops downloading and starts again. Running downloads continue afterwards.</p>
</ConfirmDialog>
