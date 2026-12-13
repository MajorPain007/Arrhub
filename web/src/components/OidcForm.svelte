<script lang="ts">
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
      toast('Redirect URL copied');
    } catch {
      copied = false;
    }
  }
</script>

<div class="field">
  <span>Redirect URL (enter it at the provider)</span>
  <div class="copy">
    <input class="input" readonly value={redirectUrl} aria-label="Redirect URL" onfocus={(e) => e.currentTarget.select()} />
    <button type="button" class="btn" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
  </div>
  {#if copied === false}<Notice>The browser did not allow copying, for example because arrhub runs without HTTPS. Select the URL and copy it with Ctrl+C or Cmd+C.</Notice>{/if}
</div>
{#if locked}<p class="dim">Set by ARRHUB_OIDC_ISSUER, ARRHUB_OIDC_CLIENT_ID and ARRHUB_OIDC_CLIENT_SECRET.</p>{/if}
<label class="field"><span>Issuer URL</span><input class="input" bind:value={values.issuer} oninput={changed} placeholder="https://id.example.com" disabled={locked} autocomplete="off" /></label>
<label class="field"><span>Client ID</span><input class="input" bind:value={values.clientId} oninput={changed} disabled={locked} autocomplete="off" /></label>
<label class="field"><span>Client secret</span><input class="input" type="password" bind:value={values.clientSecret} oninput={changed} placeholder={secretSet ? 'Set, leave empty to keep it' : ''} disabled={locked} autocomplete="new-password" /></label>
{#if error}<Notice>{error}</Notice>{/if}
{#if result}
  <Notice kind="ok">The provider answers. Issuer {result.issuer}, {result.keys} signing {result.keys === 1 ? 'key' : 'keys'}.</Notice>
{/if}
<div class="actions"><button type="button" class="btn" disabled={busy} onclick={test}>{busy ? 'Testing…' : 'Test configuration'}</button></div>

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
