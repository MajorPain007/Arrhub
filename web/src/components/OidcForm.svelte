<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Notice from './Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { OidcInput, OidcTest } from '../lib/auth.ts';

  let {
    values = $bindable(),
    tested = $bindable(false),
    secretSet,
    locked,
    redirectUrl,
  }: { values: OidcInput; tested?: boolean; secretSet: boolean; locked: boolean; redirectUrl: string } = $props();
  let result = $state<OidcTest | null>(null);
  let error = $state('');
  let busy = $state(false);
  let copied = $state<boolean | null>(null);

  function changed() {
    tested = false;
    result = null;
    error = '';
  }

  async function test() {
    busy = true;
    changed();
    try {
      result = await request<OidcTest>('POST', '/api/auth/oidc/test', values);
      tested = true;
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(redirectUrl);
      copied = true;
      toast(t('oidc.redirectCopied'));
    } catch {
      copied = false;
    }
  }
</script>

<div class="field">
  <span>{t('oidc.redirect')}</span>
  <div class="copy">
    <input class="input" readonly value={redirectUrl} aria-label={t('oidc.redirectLabel')} onfocus={(e) => e.currentTarget.select()} />
    <button type="button" class="btn" onclick={copy}>{copied ? t('common.copied') : t('common.copy')}</button>
  </div>
  {#if copied === false}<Notice>{t('oidc.copyBlocked')}</Notice>{/if}
</div>
{#if locked}<p class="dim">{t('oidc.locked')}</p>{/if}
<label class="field"><span>{t('oidc.issuer')}</span><input class="input" bind:value={values.issuer} oninput={changed} placeholder="https://id.example.com" disabled={locked} autocomplete="off" /></label>
<label class="field"><span>{t('oidc.clientId')}</span><input class="input" bind:value={values.clientId} oninput={changed} disabled={locked} autocomplete="off" /></label>
<label class="field"><span>{t('oidc.clientSecret')}</span><input class="input" type="password" bind:value={values.clientSecret} oninput={changed} placeholder={secretSet ? t('oidc.secretSet') : ''} disabled={locked} autocomplete="new-password" /></label>
{#if error}<Notice>{error}</Notice>{/if}
{#if result}
  <Notice kind="ok">{t('oidc.answers', { issuer: result.issuer, count: result.keys })}</Notice>
{/if}
<div class="actions"><button type="button" class="btn" disabled={busy} onclick={test}>{busy ? t('oidc.testing') : t('oidc.test')}</button></div>

<style>
  .copy {
    display: flex;
    gap: var(--s2);
  }

  .copy .input {
    flex: 1;
    min-width: 0;
  }
</style>
