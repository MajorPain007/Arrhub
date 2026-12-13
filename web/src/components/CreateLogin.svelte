<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Notice from './Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { clampRunes, maxUsername, minPassword, newPasswordProblem, type OidcInput } from '../lib/auth.ts';

  let {
    ondone,
    onerror,
    oncancel,
    cancelLabel,
    oidc,
    ready = true,
  }: { ondone: () => void; onerror?: (e: unknown) => void; oncancel?: () => void; cancelLabel?: string; oidc?: OidcInput; ready?: boolean } = $props();
  let username = $state('admin');
  let password = $state('');
  let repeat = $state('');
  let error = $state('');
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = newPasswordProblem(password, repeat);
    if (error) return;
    busy = true;
    try {
      await request('POST', '/api/auth/setup', oidc ? { mode: 'oidc', username, password, ...oidc } : { mode: 'local', username, password });
      ondone();
    } catch (err) {
      error = messageOf(err);
      onerror?.(err);
    } finally {
      busy = false;
    }
  }
</script>

<form onsubmit={submit} novalidate>
  <label class="field"><span>{t('login.username')}</span><input class="input" bind:value={username} oninput={() => (username = clampRunes(username, maxUsername))} autocomplete="username" required /></label>
  <label class="field"><span>{t('password.min', { count: minPassword })}</span><input class="input" type="password" bind:value={password} autocomplete="new-password" required /></label>
  <label class="field"><span>{t('password.repeat')}</span><input class="input" type="password" bind:value={repeat} autocomplete="new-password" required /></label>
  {#if error}<Notice>{error}</Notice>{/if}
  <div class="actions">
    {#if oncancel}<button type="button" class="btn" disabled={busy} onclick={oncancel}>{cancelLabel ?? t('common.cancel')}</button>{/if}
    <button class="btn primary" disabled={busy || !username || !ready}>{oidc ? t('login.finishSetup') : t('login.create')}</button>
  </div>
</form>
