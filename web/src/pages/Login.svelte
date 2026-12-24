<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import AuthCard from '../components/AuthCard.svelte';
  import LoginForm from '../components/LoginForm.svelte';
  import Loading from '../components/Loading.svelte';
  import Notice from '../components/Notice.svelte';
  import { localLogin, loginView, mayStartOIDC, oidcStart, type AuthStatus } from '../lib/auth.ts';

  let { status, ondone }: { status: AuthStatus; ondone: () => void } = $props();
  let hash = $state(location.hash);
  let shown = $derived(loginView(status.mode, hash));

  $effect(() => {
    if (shown.view !== 'redirect') return;
    if (mayStartOIDC(sessionStorage, Date.now())) location.assign(oidcStart);
    else location.replace('#/login/failed/loop');
  });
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
    <LoginForm label={t('login.title')} {ondone} />
    {#if status.mode === 'oidc'}<p class="dim hint"><a href={oidcStart}>{t('login.withOidc')}</a></p>{/if}
  </AuthCard>
{/if}

<style>
  .hint {
    margin: var(--s3) 0 0;
    font-size: var(--fs-m);
  }
</style>
