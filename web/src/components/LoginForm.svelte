<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Notice from './Notice.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { passkeyMessage, passkeyProblem, passkeySupport, usePasskey, type SecondStep } from '../lib/mfa.ts';

  let { fixed, label, ondone, oncancel }: { fixed?: string; label: string; ondone: () => unknown; oncancel?: () => void } = $props();
  let username = $state('');
  let password = $state('');
  let code = $state('');
  let next = $state<SecondStep | null>(null);
  let error = $state('');
  let busy = $state(false);
  let problem = $derived(next?.passkey ? passkeyProblem(next.passkeyOrigin, location.origin, passkeySupport()) : '');

  async function run(step: () => Promise<void>, words: (e: unknown) => string) {
    busy = true;
    error = '';
    try {
      await step();
    } catch (e) {
      error = words(e);
      code = '';
      if (e instanceof ApiError && e.code === 'login_expired') restart();
    } finally {
      busy = false;
    }
  }

  function restart() {
    next = null;
    password = code = '';
  }

  function first(e: SubmitEvent) {
    e.preventDefault();
    run(async () => {
      next = (await request<SecondStep | undefined>('POST', '/api/auth/login', { username: fixed ?? username, password })) ?? null;
      if (!next) await ondone();
    }, messageOf);
  }

  function withCode(e: SubmitEvent) {
    e.preventDefault();
    run(async () => {
      await request('POST', '/api/auth/login/code', { code });
      await ondone();
    }, messageOf);
  }

  function withPasskey() {
    run(async () => {
      await usePasskey();
      await ondone();
    }, passkeyMessage);
  }

  const focus = (el: HTMLInputElement) => el.focus();
</script>

{#if !next}
  <form onsubmit={first} novalidate>
    {#if fixed === undefined}
      <label class="field"><span>{t('login.username')}</span><input class="input" bind:value={username} autocomplete="username" required /></label>
    {/if}
    <label class="field"><span>{t('login.password')}</span><input class="input" type="password" bind:value={password} autocomplete="current-password" required /></label>
    {#if error}<Notice>{error}</Notice>{/if}
    <div class="actions">
      {#if oncancel}<button type="button" class="btn" disabled={busy} onclick={oncancel}>{t('common.cancel')}</button>{/if}
      <button class="btn primary" disabled={busy || !(fixed ?? username) || !password}>{label}</button>
    </div>
  </form>
{:else}
  <form onsubmit={withCode} novalidate>
    {#if next.code}
      <label class="field"><span>{t('mfa.code')}</span><input class="input code" bind:value={code} use:focus inputmode="numeric" autocomplete="one-time-code" maxlength="7" required /></label>
    {/if}
    {#if problem}<Notice kind="info">{problem}</Notice>{/if}
    {#if error}<Notice>{error}</Notice>{/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={restart}>{t('common.back')}</button>
      {#if next.passkey && !problem}<button type="button" class="btn" class:primary={!next.code} disabled={busy} onclick={withPasskey}>{t('mfa.usePasskey')}</button>{/if}
      {#if next.code}<button class="btn primary" disabled={busy || !code}>{label}</button>{/if}
    </div>
  </form>
{/if}

<style>
  .code {
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.2em;
  }
</style>
