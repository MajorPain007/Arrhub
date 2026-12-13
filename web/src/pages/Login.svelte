<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import AuthCard from '../components/AuthCard.svelte';
  import Loading from '../components/Loading.svelte';
  import Notice from '../components/Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { localLogin, loginView, mayStartOIDC, oidcStart, type AuthStatus } from '../lib/auth.ts';

  let { status, ondone }: { status: AuthStatus; ondone: () => void } = $props();
  let hash = $state(location.hash);
  let shown = $derived(loginView(status.mode, hash));
  let username = $state('');
  let password = $state('');
  let error = $state('');
  let busy = $state(false);

  $effect(() => {
    if (shown.view !== 'redirect') return;
    if (mayStartOIDC(sessionStorage, Date.now())) location.assign(oidcStart);
    else location.replace('#/login/failed/loop');
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      await request('POST', '/api/auth/login', { username, password });
      ondone();
    } catch (err) {
      error = messageOf(err);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:window onhashchange={() => (hash = location.hash)} />

{#if shown.view === 'redirect'}
  <AuthCard title={t('login.signingIn')}>
    <Loading />
    <p class="dim hint">{t('login.redirecting')}</p>
  </AuthCard>
{:else if shown.view === 'failed'}
  <AuthCard title={t('login.failed')}>
    <Notice>{shown.reason}</Notice>
    <div class="actions"><a class="btn primary" href={oidcStart}>{t('login.tryAgain')}</a></div>
    <p class="dim hint"><a href={localLogin}>{t('login.withPassword')}</a></p>
  </AuthCard>
{:else if shown.view === 'signedout'}
  <AuthCard title={t('login.signedOut')}>
    <p class="hint">{t('login.signedOutText')}</p>
    <div class="actions"><a class="btn primary" href={oidcStart}>{t('login.signInAgain')}</a></div>
    <p class="dim hint"><a href={localLogin}>{t('login.withPassword')}</a></p>
  </AuthCard>
{:else}
  <AuthCard title={t('login.title')}>
    <form onsubmit={submit} novalidate>
      <label class="field"><span>{t('login.username')}</span><input class="input" bind:value={username} autocomplete="username" required /></label>
      <label class="field"><span>{t('login.password')}</span><input class="input" type="password" bind:value={password} autocomplete="current-password" required /></label>
      {#if error}<Notice>{error}</Notice>{/if}
      <div class="actions"><button class="btn primary" disabled={busy || !username || !password}>{t('login.title')}</button></div>
    </form>
    {#if status.mode === 'oidc'}<p class="dim hint"><a href={oidcStart}>{t('login.withOidc')}</a></p>{/if}
  </AuthCard>
{/if}

<style>
  .hint {
    margin: var(--s3) 0 0;
    font-size: var(--fs-m);
  }
</style>
