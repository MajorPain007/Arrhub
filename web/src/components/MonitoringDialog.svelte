<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { request } from '../lib/api.ts';
  import { monitorOptions, seasonPassCall } from '../lib/detail.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { open = $bindable(false), instance, id, title, onsaved }: { open?: boolean; instance: string; id: number; title: string; onsaved: () => void } = $props();
  let monitor = $state('');

  $effect(() => {
    if (open) monitor = '';
  });

  async function save() {
    if (!monitor) throw new Error(t('monitoring.choose'));
    const call = seasonPassCall(instance, id, monitor);
    await request(call.method, call.path, call.body);
    toast(t('monitoring.saved', { title }));
    onsaved();
  }
</script>

<ConfirmDialog bind:open title={t('monitoring.header')} label={t('monitoring.save')} plain onconfirm={save}>
  <label class="field slim">
    <span>{t('monitoring.label')}</span>
    <select class="input" bind:value={monitor}>
      <option value="">{t('library.noChange')}</option>
      {#each monitorOptions as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
    </select>
  </label>
</ConfirmDialog>
