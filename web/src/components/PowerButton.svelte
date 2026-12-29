<script lang="ts">
  import PowerDialog from './PowerDialog.svelte';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import type { Power } from '../lib/system.ts';

  let { instance, power = 'restart', primary = false }: { instance: Instance; power?: Power; primary?: boolean } = $props();
  let open = $state(false);
</script>

<button type="button" class="btn small" class:primary class:danger={power === 'shutdown'} onclick={() => (open = true)}>{t(`power.${power}`)}</button>

<PowerDialog bind:open {instance} {power} />
