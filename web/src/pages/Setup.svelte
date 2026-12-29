<script lang="ts">
  import AuthCard from '../components/AuthCard.svelte';
  import CreateLogin from '../components/CreateLogin.svelte';
  import OidcForm from '../components/OidcForm.svelte';
  import TwoFactor from '../components/TwoFactor.svelte';
  import ThemePicker from '../components/ThemePicker.svelte';
  import LangPicker from '../components/LangPicker.svelte';
  import Notice from '../components/Notice.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { callbackPath, setupSteps, type AuthStatus, type Mode, type OidcInput, type SetupStep } from '../lib/auth.ts';
  import { t } from '../lib/i18n.ts';
  import { pickLang } from '../lib/locale.ts';

  let { status, ondone }: { status: AuthStatus; ondone: () => void } = $props();
  let oidc = $state<OidcInput>({ issuer: '', clientId: '', clientSecret: '' });
  let tested = $state(false);
  let modes = $derived<Mode[]>(status.setupModes ?? ['local']);
  let chosen = $state<SetupStep | null>(null);
  let steps = $derived(setupSteps(modes));
  let step = $derived(chosen ?? steps[0]);
  let error = $state('');
  let busy = $state(false);

  function back() {
    chosen = modes.length > 1 ? 'choose' : 'lang';
  }

  function failed(e: unknown) {
    if (e instanceof ApiError && (e.status === 403 || e.status === 409)) ondone();
  }

  async function withoutLogin() {
    busy = true;
    error = '';
    try {
      await request('POST', '/api/auth/setup', { mode: 'none' });
      ondone();
    } catch (e) {
      error = messageOf(e);
      failed(e);
    } finally {
      busy = false;
    }
  }
</script>

{#if !status.setupOpen}
  <AuthCard title={t('setup.over.title')}>
    <Notice kind="info">{t('setup.over.text')}</Notice>
    <p class="dim hint">{t('setup.over.unraid')} <code>docker restart arrhub</code>. {t('setup.over.again')}</p>
  </AuthCard>
{:else if step === 'lang'}
  <AuthCard title={t('lang.title')}>
    <LangPicker onpick={pickLang} />
    <div class="actions">
      <button class="btn primary" onclick={() => (chosen = steps[1])}>{t('common.continue')}</button>
    </div>
  </AuthCard>
{:else if step === 'choose'}
  <AuthCard title={t('setup.welcome')}>
    <ThemePicker />
    <p class="hint">{t('setup.protect')}</p>
    <div class="choices">
      {#each modes as m (m)}
        <button class="choice" onclick={() => (chosen = m)}><b>{t(`setup.${m}.choice`)}</b><span class="dim">{t(`setup.${m}.choiceText`)}</span></button>
      {/each}
    </div>
    <p class="dim hint">{t('setup.open')}</p>
    <div class="actions"><button class="btn" onclick={() => (chosen = 'lang')}>{t('common.back')}</button></div>
  </AuthCard>
{:else if step === 'local'}
  <AuthCard title={t('setup.local.title')}>
    <ThemePicker />
    {#if status.modeLocked}<p class="dim hint">{t('setup.local.locked')}</p>{/if}
    <CreateLogin ondone={() => (chosen = 'mfa')} onerror={failed} oncancel={back} cancelLabel={t('common.back')} />
  </AuthCard>
{:else if step === 'mfa'}
  <AuthCard title={t('mfa.title')}>
    <p class="hint">{t('mfa.optional')}</p>
    <TwoFactor enabled={false} />
    <div class="actions"><button class="btn primary" onclick={ondone}>{t('mfa.toArrhub')}</button></div>
  </AuthCard>
{:else if step === 'oidc'}
  <AuthCard title={t('setup.oidc.title')}>
    {#if status.oidcLocked}
      <p class="dim hint">{t('setup.oidc.locked')}</p>
    {:else}
      <p class="dim hint">{t('setup.oidc.howto')}</p>
      <OidcForm bind:values={oidc} bind:tested secretSet={false} locked={false} redirectUrl={location.origin + callbackPath} />
    {/if}
    <p class="hint">{t('setup.oidc.emergency')} <code>/#/login/local</code>{t('setup.oidc.emergencyEnd')}</p>
    <CreateLogin {ondone} onerror={failed} {oidc} ready={status.oidcLocked || tested} oncancel={back} cancelLabel={t('common.back')} />
    {#if !status.oidcLocked && !tested}<p class="dim hint">{t('setup.oidc.testFirst')}</p>{/if}
  </AuthCard>
{:else}
  <AuthCard title={t('setup.none.title')}>
    <Notice>{t('setup.none.warn')}</Notice>
    <p class="dim hint">{t('setup.none.later')}</p>
    {#if error}<Notice>{error}</Notice>{/if}
    <div class="actions">
      <button class="btn" disabled={busy} onclick={back}>{t('common.back')}</button>
      <button class="btn danger" disabled={busy} onclick={withoutLogin}>{t('setup.none.confirm')}</button>
    </div>
  </AuthCard>
{/if}

<style>
  .hint {
    margin: var(--s3) 0;
    font-size: var(--fs-m);
  }

  .hint:first-child {
    margin-top: 0;
  }

  .choices {
    display: grid;
    gap: var(--s2);
  }

  .choice {
    display: grid;
    gap: var(--s1);
    width: 100%;
    padding: var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel2);
    color: var(--txt);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .choice:hover,
  .choice:focus-visible {
    border-color: var(--acc);
    background: var(--hover);
  }
</style>
