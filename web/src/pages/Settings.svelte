<script lang="ts">
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import CreateLogin from '../components/CreateLogin.svelte';
  import Dialog from '../components/Dialog.svelte';
  import Icon from '../components/Icon.svelte';
  import InstanceDialog from '../components/InstanceDialog.svelte';
  import LangPicker from '../components/LangPicker.svelte';
  import Loading from '../components/Loading.svelte';
  import Notice from '../components/Notice.svelte';
  import OidcForm from '../components/OidcForm.svelte';
  import ThemePicker from '../components/ThemePicker.svelte';
  import TwoFactor from '../components/TwoFactor.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import type { AuthStatus, Mode, OidcInput, OidcSettings } from '../lib/auth.ts';
  import { t, type Lang } from '../lib/i18n.ts';
  import { apps, type Instance } from '../lib/instances.ts';
  import { chooseLang } from '../lib/locale.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { status, instances, onchange, onlang, onstatus }: { status: AuthStatus; instances: Instance[]; onchange: () => Promise<void>; onlang: () => void; onstatus: () => Promise<void> } = $props();
  let formOpen = $state(false);
  let editing = $state<Instance | null>(null);
  let deleting = $state<Instance | null>(null);
  let deleteOpen = $state(false);
  let modeOpen = $state(false);
  let createOpen = $state(false);
  let target = $state<Mode>('local');
  let oidc = $state<OidcSettings | null>(null);
  let oidcValues = $state<OidcInput>({ issuer: '', clientId: '', clientSecret: '' });
  let oidcError = $state('');
  let oidcSaveError = $state('');
  let oidcBusy = $state(false);

  function edit(i: Instance | null) {
    editing = i;
    formOpen = true;
  }

  function askDelete(i: Instance) {
    deleting = i;
    deleteOpen = true;
  }

  async function remove() {
    await request('DELETE', `/api/instances/${deleting?.id}`);
    await onchange();
    toast(t('settings.instanceDeleted', { id: deleting?.id ?? '' }));
  }

  function askMode(m: Mode) {
    if (m === 'local' && status.setupRequired) {
      createOpen = true;
      return;
    }
    target = m;
    modeOpen = true;
  }

  async function switchMode() {
    await request('PUT', '/api/auth/mode', { mode: target });
    await onstatus();
    toast(t(`settings.switched.${target}`));
  }

  async function loadOidc() {
    try {
      oidc = await request<OidcSettings>('GET', '/api/auth/oidc');
      oidcValues = { issuer: oidc.issuer, clientId: oidc.clientId, clientSecret: '' };
      oidcError = '';
    } catch (e) {
      oidcError = messageOf(e);
    }
  }

  loadOidc();

  async function saveOidc() {
    oidcBusy = true;
    oidcSaveError = '';
    try {
      await request('PUT', '/api/auth/oidc', oidcValues);
      await loadOidc();
      toast(t('settings.oidcSaved'));
    } catch (e) {
      oidcSaveError = messageOf(e);
    } finally {
      oidcBusy = false;
    }
  }

  async function created() {
    createOpen = false;
    await onstatus();
    toast(t('settings.loginEnabled'));
  }

  let langBusy = $state(false);
  let langError = $state('');

  async function pickLang(next: Lang) {
    langBusy = true;
    try {
      langError = (await chooseLang(next)).join(' ');
      onlang();
    } catch (e) {
      langError = messageOf(e);
    }
    langBusy = false;
  }

  let version = $state('');
  request<{ version: string }>('GET', '/api/version').then((v) => (version = v.version), () => {});

  async function saved() {
    await onchange();
    toast(t('settings.instanceSaved'));
  }
</script>

<section>
  <div class="bar">
    <h2>{t('settings.instances')}</h2>
    <button class="btn primary" onclick={() => edit(null)}><Icon name="plus" />{t('settings.addInstance')}</button>
  </div>
  {#if instances.length === 0}
    <p class="dim">{t('settings.noInstances')}</p>
  {:else}
    <table class="list">
      <thead><tr><th>{t('common.name')}</th><th>ID</th><th>{t('settings.col.type')}</th><th>URL</th><th></th></tr></thead>
      <tbody>
        {#each instances as i (i.id)}
          <tr>
            <td data-label={t('common.name')}>{i.name}</td>
            <td data-label="ID">{i.id}</td>
            <td data-label={t('settings.col.type')}>{apps[i.type].label}</td>
            <td data-label="URL">{i.url}</td>
            <td class="end">
              {#if i.locked}
                <span class="dim">{t('settings.changeInEnv')}</span>
              {:else}
                <button class="btn" onclick={() => edit(i)}><Icon name="edit" />{t('common.edit')}</button>
                <button class="btn danger" onclick={() => askDelete(i)}><Icon name="trash" />{t('common.delete')}</button>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</section>

<section>
  <h2>{t('settings.appearance')}</h2>
  <LangPicker disabled={langBusy} onpick={pickLang} />
  <p class="dim gap">{t('lang.help')}</p>
  {#if langError}<Notice>{t('lang.failed', { error: langError })}</Notice>{/if}
  <ThemePicker />
  <p class="dim">{t('settings.browserOnly')}</p>
</section>

<section>
  <h2>{t('settings.login')}</h2>
  {#if status.modeLocked}
    <p class="dim">{t('settings.modeLocked', { mode: t(`settings.mode.${status.mode}`) })}</p>
  {:else}
    <fieldset class="optionrow">
      <legend>{t('settings.signInWith')}</legend>
      {#each ['local', 'oidc', 'none'] as const as m (m)}
        <button class="btn" class:primary={status.mode === m} aria-pressed={status.mode === m} onclick={() => status.mode !== m && askMode(m)}>{t(`settings.mode.${m}`)}</button>
      {/each}
    </fieldset>
  {/if}
  {#if status.mode === 'local'}
    <p class="dim">{status.username ? t('settings.localActiveUser', { name: status.username }) : t('settings.localActive')}</p>
  {:else if status.mode === 'oidc'}
    <p class="dim">{status.username ? t('settings.oidcActiveUser', { name: status.username }) : t('settings.oidcActive')} {t('settings.emergency')} <code>/#/login/local</code>.</p>
  {:else}
    <p class="warn">{t('settings.loginOff')}</p>
  {/if}
  {#if status.mode !== 'none' && !status.setupRequired}
    <h3>{t('mfa.title')}</h3>
    <div class="mfa"><TwoFactor enabled={!!status.twoFactor} onchange={onstatus} /></div>
  {/if}
  <h3>OIDC</h3>
  <Notice kind="info">{t('settings.oidcLimit')}</Notice>
  {#if oidcError}
    <Notice>{t('settings.oidcFailed', { error: oidcError })}</Notice>
  {:else if !oidc}
    <Loading />
  {:else}
    <form class="oidc" onsubmit={(e) => { e.preventDefault(); saveOidc(); }} novalidate>
      <OidcForm bind:values={oidcValues} secretSet={oidc.secretSet} locked={oidc.locked} redirectUrl={oidc.redirectUrl} />
      {#if oidcSaveError}<Notice>{oidcSaveError}</Notice>{/if}
      {#if !oidc.locked}<div class="actions"><button class="btn primary" disabled={oidcBusy}>{t('settings.saveOidc')}</button></div>{/if}
    </form>
    {#if status.mode !== 'oidc'}<p class="dim">{t('settings.oidcHow')}</p>{/if}
  {/if}
</section>

{#if version}<p class="dim">arrhub {version}</p>{/if}

<InstanceDialog bind:open={formOpen} {editing} onsaved={saved} />

<ConfirmDialog bind:open={deleteOpen} title={t('settings.deleteTitle', { name: deleting?.name ?? '' })} label={t('common.delete')} danger onconfirm={remove}>
  <p>{t('settings.deleteText')} <b>{deleting?.id}</b> {t('settings.deleteTextEnd')}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={modeOpen} title={t(`settings.ask.${target}`)} label={target === 'none' ? t('settings.disableLogin') : t('common.switch')} danger={target === 'none'} onconfirm={switchMode}>
  {#if target === 'none'}
    <Notice>{t('settings.noneWarn')}</Notice>
  {:else if target === 'oidc'}
    <p>{t('settings.oidcSwitch')} <code>/#/login/local</code>.</p>
  {:else}
    <p>{t('settings.localSwitch')} <code>ARRHUB_RESET_PASSWORD</code> {t('settings.localSwitchEnd')}</p>
  {/if}
</ConfirmDialog>

<Dialog bind:open={createOpen} title={t('settings.enableLogin')}>
  <p class="gap">{t('settings.enableLoginText')}</p>
  <CreateLogin ondone={created} onerror={(e) => e instanceof ApiError && e.status === 409 && onstatus()} oncancel={() => (createOpen = false)} />
</Dialog>

<style>
  section {
    max-width: 1100px;
    margin-bottom: 32px;
  }

  p {
    margin: 0;
  }

  h2 {
    padding-bottom: var(--s2);
    font-size: 21px;
  }

  h3 {
    margin: var(--s4) 0 var(--s2);
    font-size: 16px;
    font-weight: 700;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
  }

  .warn {
    color: var(--warn);
  }

  .mfa {
    max-width: 640px;
  }

  .oidc {
    max-width: 560px;
    margin: var(--s3) 0;
  }

  .gap {
    margin-bottom: var(--s4);
  }

  .end .btn + .btn {
    margin-left: 6px;
  }
</style>
