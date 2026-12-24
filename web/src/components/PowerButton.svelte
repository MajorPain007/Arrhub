<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { sabRun } from '../lib/sab.ts';
  import { powerCall, type Power } from '../lib/system.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance, power = 'restart', primary = false }: { instance: Instance; power?: Power; primary?: boolean } = $props();
  let open = $state(false);
  let app = $derived(instance.name);

  async function run() {
    const c = powerCall(instance.id, instance.type, power);
    if (instance.type === 'sabnzbd') await sabRun(c);
    else await request(c.method, c.path);
    toast(t(`power.${power}.done`, { app }));
  }
</script>

<button type="button" class="btn small" class:primary class:danger={power === 'shutdown'} onclick={() => (open = true)}>{t(`power.${power}`)}</button>

<ConfirmDialog bind:open title={t(`power.${power}.title`, { app })} label={t(`power.${power}`)} danger={power === 'shutdown'} onconfirm={run}>
  <p>{t(`power.${power}.text`, { app })}</p>
</ConfirmDialog>
