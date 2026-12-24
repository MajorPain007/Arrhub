<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { minPassword, newPasswordProblem } from '../lib/auth.ts';

  let { open = $bindable(false) }: { open?: boolean } = $props();
  let current = $state('');
  let password = $state('');
  let repeat = $state('');
  let error = $state('');
  let done = $state(false);
  let busy = $state(false);

  $effect(() => {
    if (open) {
      current = password = repeat = error = '';
      done = false;
    }
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = newPasswordProblem(password, repeat);
    if (error) return;
    busy = true;
    try {
      await request('POST', '/api/auth/password', { current, new: password });
      done = true;
    } catch (err) {
      error = messageOf(err);
    } finally {
      busy = false;
    }
  }
</script>

<Dialog bind:open {busy} guard title={t('header.changePassword')}>
  {#if done}
    <Notice kind="info">{t('password.changed')}</Notice>
    <div class="actions"><button class="btn primary" onclick={() => (open = false)}>{t('common.close')}</button></div>
  {:else}
    <form onsubmit={submit} novalidate>
      <label class="field"><span>{t('password.current')}</span><input class="input" type="password" bind:value={current} autocomplete="current-password" /></label>
      <label class="field"><span>{t('password.new', { count: minPassword })}</span><input class="input" type="password" bind:value={password} autocomplete="new-password" /></label>
      <label class="field"><span>{t('password.repeatNew')}</span><input class="input" type="password" bind:value={repeat} autocomplete="new-password" /></label>
      {#if error}<Notice>{error}</Notice>{/if}
      <div class="actions">
        <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>{t('common.cancel')}</button>
        <button class="btn primary" disabled={busy || !current}>{t('header.changePassword')}</button>
      </div>
    </form>
  {/if}
</Dialog>
