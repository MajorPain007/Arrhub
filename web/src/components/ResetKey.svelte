<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Notice from './Notice.svelte';
  import { request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { hrefFor } from '../lib/router.ts';
  import { resetKeyPath } from '../lib/system.ts';

  let { instance }: { instance: Instance } = $props();
  let open = $state(false);
  let adopted = $state<boolean | null>(null);
  let app = $derived(instance.name);
  let env = $derived(`ARRHUB_${instance.id.toUpperCase()}_APIKEY`);

  async function reset() {
    adopted = (await request<{ adopted: boolean }>('POST', resetKeyPath(instance.id))).adopted;
  }
</script>

<div class="field slim">
  <span>{t('resetkey.label')}</span>
  <div class="actions"><button type="button" class="btn small" onclick={() => (open = true)}>{t('resetkey.button')}</button></div>
  {#if adopted === true}
    <Notice kind="ok">{t('resetkey.adopted', { app })}</Notice>
  {:else if adopted === false && instance.locked}
    <Notice>{t('resetkey.env', { app, env })}</Notice>
  {:else if adopted === false}
    <Notice>{t('resetkey.enter', { app })} <a class="link" href={hrefFor({ page: 'settings' })}>{t('resetkey.open')}</a></Notice>
  {/if}
</div>

<ConfirmDialog bind:open title={t('resetkey.title', { app })} label={t('resetkey.button')} danger onconfirm={reset}>
  <p>{t('resetkey.text', { app })}</p>
  <p>{instance.locked ? t('resetkey.textEnv', { app, env }) : t('resetkey.textFile', { app })}</p>
</ConfirmDialog>
