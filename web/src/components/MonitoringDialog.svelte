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

<ConfirmDialog bind:open title={t('monitoring.title', { title })} label={t('monitoring.save')} onconfirm={save}>
  <p>{t('monitoring.intro', { title })}</p>
  <label class="field">
    <span>{t('add.monitor')}</span>
    <select class="input" bind:value={monitor}>
      <option value="">{t('monitoring.chooseOption')}</option>
      {#each monitorOptions as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
    </select>
  </label>
</ConfirmDialog>
