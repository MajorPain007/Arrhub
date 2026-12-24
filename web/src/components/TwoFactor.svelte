<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Icon from './Icon.svelte';
  import LoginForm from './LoginForm.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { clampRunes } from '../lib/auth.ts';
  import { dateText } from '../lib/format.ts';
  import { addPasskey, groupSecret, maxPasskeyName, needsConfirm, passkeyMessage, passkeyProblem, passkeySupport, type Passkey, type TotpSetup, type TwoFactor } from '../lib/mfa.ts';
  import { toast } from '../lib/toast.svelte.ts';

  type View = { kind: 'list' } | { kind: 'confirm'; then: () => Promise<void> } | { kind: 'totp'; setup: TotpSetup } | { kind: 'name'; passkey?: Passkey } | { kind: 'remove'; passkey?: Passkey };

  let { enabled, onchange }: { enabled: boolean; onchange?: () => Promise<void> } = $props();
  let mfa = $state<TwoFactor | null>(null);
  let view = $state<View>({ kind: 'list' });
  let code = $state('');
  let name = $state('');
  let error = $state('');
  let busy = $state(false);
  let problem = $derived(mfa ? passkeyProblem(mfa.passkeyOrigin, location.origin, passkeySupport()) : '');

  async function load() {
    try {
      mfa = await request<TwoFactor>('GET', '/api/auth/mfa');
    } catch (e) {
      error = messageOf(e);
    }
  }

  $effect(() => {
    void enabled;
    load();
  });

  function show(next: View) {
    view = next;
    code = error = '';
    name = next.kind === 'name' ? (next.passkey?.name ?? '') : '';
  }

  async function run(step: () => Promise<void>) {
    busy = true;
    error = '';
    try {
      await step();
    } catch (e) {
      if (needsConfirm(e)) show({ kind: 'confirm', then: step });
      else error = passkeyMessage(e);
    } finally {
      busy = false;
    }
  }

  function guarded(step: () => Promise<void>) {
    if (mfa?.confirmed) run(step);
    else show({ kind: 'confirm', then: step });
  }

  async function changed(text: string) {
    await load();
    show({ kind: 'list' });
    toast(text);
    await onchange?.();
  }

  async function proceed(step: () => Promise<void>) {
    await load();
    show({ kind: 'list' });
    await run(step);
  }

  const startTotp = () => guarded(async () => show({ kind: 'totp', setup: await request<TotpSetup>('POST', '/api/auth/mfa/totp') }));

  const confirmTotp = () =>
    run(async () => {
      await request('PUT', '/api/auth/mfa/totp', { code });
      await changed(t('mfa.appOn'));
    });

  const saveName = (passkey?: Passkey) =>
    run(async () => {
      if (passkey) await request('PUT', `/api/auth/mfa/passkeys/${passkey.id}`, { name });
      else await addPasskey(name);
      await changed(passkey ? t('mfa.renamed') : t('mfa.added'));
    });

  const remove = (passkey?: Passkey) =>
    run(async () => {
      await request('DELETE', passkey ? `/api/auth/mfa/passkeys/${passkey.id}` : '/api/auth/mfa/totp');
      await changed(t('mfa.removed'));
    });
</script>

{#if view.kind === 'confirm'}
  <p class="gap">{t('mfa.confirm')}</p>
  <LoginForm fixed={mfa?.username ?? ''} label={t('common.continue')} oncancel={() => show({ kind: 'list' })} ondone={() => view.kind === 'confirm' && proceed(view.then)} />
{:else if view.kind === 'totp'}
  {@const setup = view.setup}
  <form onsubmit={(e) => { e.preventDefault(); confirmTotp(); }} novalidate>
    <p class="gap">{t('mfa.scan')}</p>
    <svg class="qr" viewBox="-4 -4 {setup.qrSize + 8} {setup.qrSize + 8}" role="img" aria-label={t('mfa.qr')} shape-rendering="crispEdges"><path d={setup.qrPath} /></svg>
    <p class="dim gap">{t('mfa.typeKey')} <code class="key">{groupSecret(setup.secret)}</code></p>
    <label class="field"><span>{t('mfa.code')}</span><input class="input" bind:value={code} inputmode="numeric" autocomplete="one-time-code" maxlength="7" /></label>
    {#if error}<Notice>{error}</Notice>{/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={() => show({ kind: 'list' })}>{t('common.cancel')}</button>
      <button class="btn primary" disabled={busy || !code}>{t('mfa.activate')}</button>
    </div>
  </form>
{:else if view.kind === 'name'}
  {@const passkey = view.passkey}
  <form onsubmit={(e) => { e.preventDefault(); saveName(passkey); }} novalidate>
    <label class="field"><span>{t('mfa.passkeyName')}</span><input class="input" bind:value={name} oninput={() => (name = clampRunes(name, maxPasskeyName))} placeholder={t('mfa.namePlaceholder')} /></label>
    {#if error}<Notice>{error}</Notice>{/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={() => show({ kind: 'list' })}>{t('common.cancel')}</button>
      <button class="btn primary" disabled={busy || !name.trim()}>{passkey ? t('mfa.rename') : t('mfa.addPasskey')}</button>
    </div>
  </form>
{:else if view.kind === 'remove'}
  {@const passkey = view.passkey}
  <p class="gap">{passkey ? t('mfa.removePasskey', { name: passkey.name }) : t('mfa.removeApp')}</p>
  {#if mfa && Number(mfa.code) + mfa.passkeys.length === 1}<Notice>{t('mfa.lastOne')}</Notice>{/if}
  {#if error}<Notice>{error}</Notice>{/if}
  <div class="actions">
    <button class="btn" disabled={busy} onclick={() => show({ kind: 'list' })}>{t('common.cancel')}</button>
    <button class="btn danger" disabled={busy} onclick={() => remove(passkey)}>{t('mfa.remove')}</button>
  </div>
{:else if mfa}
  <p class="dim gap">{t('mfa.intro')}</p>
  <div class="row">
    <span><b>{t('mfa.app')}</b> <span class="badge">{mfa.code ? t('mfa.on') : t('mfa.off')}</span></span>
    <span class="buttons">
      <button class="btn small" disabled={busy} onclick={startTotp}>{mfa.code ? t('mfa.again') : t('mfa.setUp')}</button>
      {#if mfa.code}<button class="btn small danger" disabled={busy} onclick={() => guarded(async () => show({ kind: 'remove' }))}><Icon name="trash" size={16} />{t('mfa.remove')}</button>{/if}
    </span>
  </div>
  {#each mfa.passkeys as p (p.id)}
    <div class="row">
      <span><b>{p.name}</b> <span class="dim">{t('mfa.passkeySince', { date: dateText(p.created) })}</span></span>
      <span class="buttons">
        <button class="btn small" disabled={busy} onclick={() => show({ kind: 'name', passkey: p })}><Icon name="edit" size={16} />{t('mfa.rename')}</button>
        <button class="btn small danger" disabled={busy} onclick={() => guarded(async () => show({ kind: 'remove', passkey: p }))}><Icon name="trash" size={16} />{t('mfa.remove')}</button>
      </span>
    </div>
  {/each}
  <div class="row">
    <span><b>{t('mfa.passkeys')}</b> <span class="dim">{problem || t('mfa.passkeysText')}</span></span>
    <span class="buttons"><button class="btn small" disabled={busy || !!problem} onclick={() => guarded(async () => show({ kind: 'name' }))}><Icon name="plus" size={16} />{t('mfa.addPasskey')}</button></span>
  </div>
  {#if error}<Notice>{error}</Notice>{/if}
  <p class="dim gap">{t('mfa.emergency')} <code>ARRHUB_RESET_PASSWORD</code>{t('mfa.emergencyEnd')}</p>
{:else if error}
  <Notice>{error}</Notice>
{:else}
  <Skeleton rows={2} />
{/if}

<style>
  p {
    margin: 0;
  }

  .gap {
    margin: var(--s2) 0 var(--s3);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2) var(--s3);
    padding: var(--s3) 0;
    border-top: 1px solid var(--line2);
  }

  .row > :first-child {
    flex: 1 1 200px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .qr {
    display: block;
    width: min(220px, 100%);
    margin: 0 auto var(--s3);
    border-radius: var(--radius);
    background: var(--qr-paper);
    fill: var(--qr-ink);
  }

  .key {
    overflow-wrap: anywhere;
    user-select: all;
  }
</style>
