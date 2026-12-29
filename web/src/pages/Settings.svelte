<script lang="ts">
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import CreateLogin from '../components/CreateLogin.svelte';
  import Dialog from '../components/Dialog.svelte';
  import InstanceDialog from '../components/InstanceDialog.svelte';
  import OidcForm from '../components/OidcForm.svelte';
  import Icon from '../components/Icon.svelte';
  import ThemePicker from '../components/ThemePicker.svelte';
  import LangPicker from '../components/LangPicker.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Notice from '../components/Notice.svelte';
  import TwoFactor from '../components/TwoFactor.svelte';
  import TokenDialog from '../components/TokenDialog.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { applyGlass, GLASS_LEVELS, glassOf, saveGlass, supportsRefraction, type Glass } from '../lib/glass.ts';
  import { look } from '../lib/look.svelte.ts';
  import { hrefFor } from '../lib/router.ts';
  import type { AuthStatus, Mode, OidcInput, OidcSettings } from '../lib/auth.ts';
  import { groupByType, typeLabels, type Instance } from '../lib/instances.ts';
  import { t } from '../lib/i18n.ts';
  import { loadFormats, setFormats } from '../lib/locale.ts';
  import { DATE_FORMATS, DECIMALS, TIME_FORMATS, WEEK_STARTS, dateText, firstWeekday, locale, sizeText, timeText, type Formats } from '../lib/format.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { when, type ApiToken } from '../lib/tokens.ts';

  let { status, instances, error, onchange, onstatus }: { status: AuthStatus; instances: Instance[] | null; error: string; onchange: () => Promise<void>; onstatus: () => Promise<void> } = $props();
  function pickGlass(level: Glass) {
    glass = level;
    saveGlass(localStorage, level);
    applyGlass(document.documentElement, level, supportsRefraction(navigator));
  }

  let sorted = $derived(groupByType(instances ?? []).flatMap((g) => g.instances));
  let glass = $state<Glass>(glassOf(localStorage));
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
  let oidcBusy = $state(false);
  let tokens = $state<ApiToken[] | null>(null);
  let tokensError = $state('');
  let tokenOpen = $state(false);
  let revoking = $state<ApiToken | null>(null);
  let revokeOpen = $state(false);

  function edit(i: Instance | null) {
    editing = i;
    formOpen = true;
  }

  let shownBusy = $state(false);

  async function setShown(i: Instance, key: 'hideCalendar' | 'hideDashboard', shown: boolean) {
    shownBusy = true;
    try {
      await request('PUT', `/api/instances/${i.id}`, { ...i, apiKey: '', [key]: !shown });
      await onchange();
    } catch (e) {
      toast(messageOf(e));
      await onchange();
    } finally {
      shownBusy = false;
    }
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

  async function loadTokens() {
    try {
      tokens = await request<ApiToken[]>('GET', '/api/tokens');
      tokensError = '';
    } catch (e) {
      tokensError = messageOf(e);
    }
  }

  loadTokens();

  function askRevoke(token: ApiToken) {
    revoking = token;
    revokeOpen = true;
  }

  async function revoke() {
    await request('DELETE', `/api/tokens/${revoking?.id}`);
    await loadTokens();
    toast(t('settings.tokenRevoked', { name: revoking?.name ?? '' }));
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
    try {
      await request('PUT', '/api/auth/oidc', oidcValues);
      await loadOidc();
      toast(t('settings.oidcSaved'));
    } catch (e) {
      toast(messageOf(e));
    } finally {
      oidcBusy = false;
    }
  }

  async function created() {
    createOpen = false;
    await onstatus();
    toast(t('settings.loginEnabled'));
  }

  let formats = $state<Formats | null>(null);
  const sample = new Date(2026, 11, 13, 17, 30);

  loadFormats().then((f) => (formats = f));

  let saving = Promise.resolve();

  function pickFormat(field: keyof Formats, value: string) {
    if (!formats) return;
    const next = { ...formats, [field]: value };
    formats = next;
    setFormats(next);
    saving = saving
      .then(() => request('PUT', '/api/settings/formats', next))
      .catch(async (e) => {
        toast(messageOf(e));
        formats = (await loadFormats()) ?? formats;
      });
  }

  async function saved() {
    await onchange();
    toast(t('settings.instanceSaved'));
  }
</script>

<section>
  <div class="bar">
    <h2>{t('settings.instances')}</h2>
    <button class="btn primary" onclick={() => edit(null)}><Icon name="plus" size={16} />{t('settings.addInstance')}</button>
  </div>
  {#if error}
    <Notice>{t('settings.instancesFailed', { error })}</Notice>
  {:else if !instances}
    <Skeleton rows={3} />
  {:else if sorted.length === 0}
    <p class="dim">{t('settings.noInstances')}</p>
  {:else}
    <table class="list">
      <thead><tr><th>{t('common.name')}</th><th>{t('settings.col.id')}</th><th>{t('settings.col.type')}</th><th>{t('settings.col.url')}</th><th>{t('settings.col.source')}</th><th>{t('settings.col.calendar')}</th><th>{t('settings.col.dashboard')}</th><th></th></tr></thead>
      <tbody>
        {#each sorted as i (i.id)}
          <tr>
            <td data-label={t('common.name')}>{i.name}</td>
            <td data-label={t('settings.col.id')} class="dim">{i.id}</td>
            <td data-label={t('settings.col.type')}>{typeLabels[i.type]}</td>
            <td class="long" data-label={t('settings.col.url')}>{i.url}</td>
            <td data-label={t('settings.col.source')}>{#if i.locked}<span class="badge" title={t('settings.fromEnv')}>{'env'}</span>{:else}<span class="badge">{'arrhub.json'}</span>{/if}</td>
            <td data-label={t('settings.col.calendar')}>
              {#if i.type === 'sonarr' || i.type === 'radarr'}
                <label class="check"><input type="checkbox" checked={!i.hideCalendar} disabled={i.locked || shownBusy} aria-label={t('settings.showInCalendar', { name: i.name })} onchange={(e) => setShown(i, 'hideCalendar', e.currentTarget.checked)} />{t('common.show')}</label>
              {:else}<span class="dim">–</span>{/if}
            </td>
            <td data-label={t('settings.col.dashboard')}>
              <label class="check"><input type="checkbox" checked={!i.hideDashboard} disabled={i.locked || shownBusy} aria-label={t('settings.showOnDashboard', { name: i.name })} onchange={(e) => setShown(i, 'hideDashboard', e.currentTarget.checked)} />{t('common.show')}</label>
            </td>
            <td class="end">
              {#if i.locked}
                <span class="dim">{t('settings.changeInEnv')}</span>
              {:else}
                <button class="btn small" onclick={() => edit(i)}><Icon name="edit" size={16} />{t('common.edit')}</button>
                <button class="btn small danger" onclick={() => askDelete(i)}><Icon name="trash" size={16} />{t('common.delete')}</button>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if instances.some((i) => i.locked)}<p class="dim">{t('settings.shownEnv')}</p>{/if}
  {/if}
</section>

<section>
  <h2>{t('settings.appearance')}</h2>
  <LangPicker />
  <ThemePicker />
  {#if look.name === 'glass'}
    <fieldset class="optionrow">
      <legend class="dim">{t('settings.glass')}</legend>
      {#each GLASS_LEVELS as g (g)}
        <button class="btn" class:primary={glass === g} aria-pressed={glass === g} onclick={() => pickGlass(g)}>{t(`settings.glass.${g}`)}</button>
      {/each}
    </fieldset>
  {/if}
  <p class="dim">{t('settings.browserOnly')}</p>
</section>

<section>
  <h2>{t('formats.title')}</h2>
  {#if formats}
    <div class="formats">
      <label class="field"><span>{t('formats.date')}</span>
        <select class="input" value={formats.date} onchange={(e) => pickFormat('date', e.currentTarget.value)}>
          <option value="">{t('formats.system')}</option>
          {#each DATE_FORMATS as f (f)}<option value={f}>{f}</option>{/each}
        </select>
      </label>
      <label class="field"><span>{t('formats.time')}</span>
        <select class="input" value={formats.time} onchange={(e) => pickFormat('time', e.currentTarget.value)}>
          <option value="">{t('formats.system')}</option>
          {#each TIME_FORMATS as f (f)}<option value={f}>{t(`formats.time.${f}`)}</option>{/each}
        </select>
      </label>
      <label class="field"><span>{t('formats.decimal')}</span>
        <select class="input" value={formats.decimal} onchange={(e) => pickFormat('decimal', e.currentTarget.value)}>
          <option value="">{t('formats.system')}</option>
          {#each DECIMALS as f (f)}<option value={f}>{t(`formats.decimal.${f}`)}</option>{/each}
        </select>
      </label>
      <label class="field"><span>{t('formats.weekStart')}</span>
        <select class="input" value={formats.weekStart} onchange={(e) => pickFormat('weekStart', e.currentTarget.value)}>
          <option value="">{t('formats.system')}</option>
          {#each WEEK_STARTS as f (f)}<option value={f}>{t(`formats.weekStart.${f}`)}</option>{/each}
        </select>
      </label>
    </div>
    <p class="dim">{t('formats.preview')} {dateText(sample)} · {timeText(sample)} · {sizeText(1.5 * 1024 ** 3)} · {t('formats.weekBegins', { day: new Date(2026, 11, firstWeekday() ? 14 : 13).toLocaleDateString(locale(), { weekday: 'long' }) })}</p>
    <p class="dim">{t('formats.systemHint')}</p>
  {:else}
    <Skeleton rows={2} />
  {/if}
</section>

<section>
  <h2>{t('settings.login')}</h2>
  {#if status.modeLocked}
    <p class="dim">{t('settings.modeLocked', { mode: t(`settings.mode.${status.mode}`) })}</p>
  {:else}
    <fieldset class="optionrow">
      <legend class="dim">{t('settings.signInWith')}</legend>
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
    <Skeleton rows={3} />
  {:else}
    <form class="oidc" onsubmit={(e) => { e.preventDefault(); saveOidc(); }} novalidate>
      <OidcForm bind:values={oidcValues} secretSet={oidc.secretSet} locked={oidc.locked} redirectUrl={oidc.redirectUrl} />
      {#if !oidc.locked}<div class="actions"><button class="btn primary" disabled={oidcBusy}>{t('settings.saveOidc')}</button></div>{/if}
    </form>
    {#if status.mode !== 'oidc'}<p class="dim">{t('settings.oidcHow')}</p>{/if}
  {/if}
</section>

<section>
  <div class="bar">
    <h2>{t('settings.tokens')}</h2>
    <button class="btn primary" onclick={() => (tokenOpen = true)}><Icon name="plus" size={16} />{t('settings.createToken')}</button>
  </div>
  <p class="dim intro">{t('settings.tokensIntro')} <code>Authorization: Bearer &lt;token&gt;</code>{t('settings.tokensSee')} <a href={hrefFor({ page: 'api' })}>{t('settings.apiReference')}</a>.</p>
  {#if tokensError}
    <Notice>{t('settings.tokensFailed', { error: tokensError })}</Notice>
  {:else if !tokens}
    <Skeleton rows={3} />
  {:else if tokens.length === 0}
    <p class="dim">{t('settings.noTokens')}</p>
  {:else}
    <table class="list">
      <thead><tr><th>{t('common.name')}</th><th>{t('settings.col.access')}</th><th>{t('settings.col.created')}</th><th>{t('settings.col.lastUsed')}</th><th></th></tr></thead>
      <tbody>
        {#each tokens as tk (tk.id)}
          <tr>
            <td data-label={t('common.name')}>{tk.name}</td>
            <td data-label={t('settings.col.access')}><span class="badge">{t(`token.${tk.scope}`)}</span></td>
            <td data-label={t('settings.col.created')}>{when(tk.created)}</td>
            <td data-label={t('settings.col.lastUsed')} class:dim={!tk.lastUsed}>{when(tk.lastUsed)}</td>
            <td class="end"><button class="btn small danger" onclick={() => askRevoke(tk)}><Icon name="trash" size={16} />{t('common.revoke')}</button></td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</section>

<InstanceDialog bind:open={formOpen} {editing} onsaved={saved} />

<ConfirmDialog bind:open={deleteOpen} title={t('settings.deleteTitle', { name: deleting?.name ?? '' })} label={t('common.delete')} danger onconfirm={remove}>
  <p>{t('settings.deleteText')} <b>{deleting?.id}</b> {t('settings.deleteTextEnd')}</p>
</ConfirmDialog>

<TokenDialog bind:open={tokenOpen} oncreated={loadTokens} />

<ConfirmDialog bind:open={revokeOpen} title={t('settings.revokeTitle', { name: revoking?.name ?? '' })} label={t('common.revoke')} danger onconfirm={revoke}>
  <p>{t('settings.revokeText')}</p>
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
    margin-bottom: 24px;
  }

  p {
    margin: 0;
  }

  .warn {
    color: var(--warn);
  }

  h3 {
    margin: var(--s4) 0 var(--s2);
  }

  .mfa {
    max-width: 640px;
  }

  .oidc {
    max-width: 560px;
    margin: var(--s3) 0;
  }

  .gap {
    margin-bottom: var(--s3);
  }

  .formats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: var(--s3);
    max-width: 800px;
    margin-bottom: var(--s2);
  }

  .intro {
    margin-bottom: 10px;
  }

  .end .btn + .btn {
    margin-left: 6px;
  }
</style>
