<script lang="ts">
  import AuthCard from '../components/AuthCard.svelte';
  import CreateLogin from '../components/CreateLogin.svelte';
  import OidcForm from '../components/OidcForm.svelte';
  import ThemePicker from '../components/ThemePicker.svelte';
  import Notice from '../components/Notice.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { callbackPath, firstStep, type AuthStatus, type Mode, type OidcInput, type SetupStep } from '../lib/auth.ts';

  let { status, ondone }: { status: AuthStatus; ondone: () => void } = $props();
  const choices: Record<Mode, { title: string; text: string }> = {
    local: { title: 'With login', text: 'Username and password protect arrhub. Recommended.' },
    oidc: { title: 'Sign in with OIDC', text: 'Pocket ID, Authentik or another OIDC provider. Username and password stay as emergency access.' },
    none: { title: 'Without login', text: 'Everyone who can reach arrhub on your network can use it.' },
  };
  let oidc = $state<OidcInput>({ issuer: '', clientId: '', clientSecret: '' });
  let tested = $state(false);
  let modes = $derived<Mode[]>(status.setupModes ?? ['local']);
  let chosen = $state<SetupStep | null>(null);
  let step = $derived(chosen ?? firstStep(modes));
  let error = $state('');
  let busy = $state(false);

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
  <AuthCard title="Setup time is over">
    <Notice kind="info">For safety, arrhub can only be set up within 30 minutes after it starts. Restart the container to set up arrhub.</Notice>
    <p class="dim hint">On Unraid: Docker → arrhub → Restart. Otherwise <code>docker restart arrhub</code>. Then open this page again within 30 minutes.</p>
  </AuthCard>
{:else if step === 'choose'}
  <AuthCard title="Welcome to arrhub">
    <ThemePicker />
    <p class="hint">How should arrhub be protected?</p>
    <div class="choices">
      {#each modes as m (m)}
        <button class="choice" onclick={() => (chosen = m)}><b>{choices[m].title}</b><span class="dim">{choices[m].text}</span></button>
      {/each}
    </div>
    <p class="dim hint">This setup is open for 30 minutes after the container starts.</p>
  </AuthCard>
{:else if step === 'local'}
  <AuthCard title="Create the login for arrhub">
    <ThemePicker />
    {#if status.modeLocked}<p class="dim hint">ARRHUB_AUTH_MODE=local requires a login.</p>{/if}
    <CreateLogin {ondone} onerror={failed} oncancel={modes.length > 1 ? () => (chosen = 'choose') : undefined} cancelLabel="Back" />
  </AuthCard>
{:else if step === 'oidc'}
  <AuthCard title="Sign in with OIDC">
    {#if status.oidcLocked}
      <p class="dim hint">The OIDC provider is set by ARRHUB_OIDC_*. arrhub tests it when you finish.</p>
    {:else}
      <p class="dim hint">Create an OIDC client at your provider with the redirect URL below, enter its values and test them.</p>
      <OidcForm bind:values={oidc} bind:tested secretSet={false} locked={false} redirectUrl={location.origin + callbackPath} />
    {/if}
    <p class="hint">Emergency access: username and password for <code>/#/login/local</code>, in case the provider is down.</p>
    <CreateLogin {ondone} onerror={failed} {oidc} ready={status.oidcLocked || tested} oncancel={modes.length > 1 ? () => (chosen = 'choose') : undefined} cancelLabel="Back" />
    {#if !status.oidcLocked && !tested}<p class="dim hint">Test the configuration first.</p>{/if}
  </AuthCard>
{:else}
  <AuthCard title="Use arrhub without login?">
    <Notice>Without login everyone who can reach arrhub on your network controls all instances, their downloads and settings. Only choose this if arrhub is protected otherwise, for example by a reverse proxy with its own login.</Notice>
    <p class="dim hint">You can turn the login on later in Settings.</p>
    {#if error}<Notice>{error}</Notice>{/if}
    <div class="actions">
      <button class="btn" disabled={busy} onclick={() => (chosen = 'choose')}>Back</button>
      <button class="btn danger" disabled={busy} onclick={withoutLogin}>Use without login</button>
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
