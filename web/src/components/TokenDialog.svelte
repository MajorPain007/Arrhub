<script lang="ts">
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { clampRunes } from '../lib/auth.ts';
  import { maxTokenName, scopeHints, type ApiToken, type Scope } from '../lib/tokens.ts';

  let { open = $bindable(false), oncreated }: { open?: boolean; oncreated: () => Promise<void> } = $props();
  let name = $state('');
  let scope = $state<Scope>('read');
  let token = $state('');
  let copied = $state<boolean | null>(null);
  let error = $state('');
  let busy = $state(false);
  let field = $state<HTMLInputElement>();

  $effect(() => {
    token = '';
    copied = null;
    if (!open) return;
    name = error = '';
    scope = 'read';
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      const created = await request<ApiToken & { token: string }>('POST', '/api/tokens', { name, scope });
      token = created.token;
      await oncreated();
    } catch (err) {
      error = messageOf(err);
    } finally {
      busy = false;
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(token);
      copied = true;
      toast('Token copied');
    } catch {
      copied = false;
      field?.select();
    }
  }
</script>

<Dialog bind:open {busy} title={token ? 'Token created' : 'Create API token'}>
  {#if token}
    <Notice kind="info">Copy the token now. arrhub shows it only this once and stores only its hash.</Notice>
    <div class="copy">
      <input class="input" bind:this={field} readonly value={token} aria-label="API token" onfocus={(e) => e.currentTarget.select()} />
      <button class="btn primary" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
    </div>
    {#if copied === false}<Notice>The browser did not allow copying, for example because arrhub runs without HTTPS. The token is selected: copy it with Ctrl+C or Cmd+C.</Notice>{/if}
    <div class="actions"><button class="btn" onclick={() => (open = false)}>Done</button></div>
  {:else}
    <form onsubmit={submit} novalidate>
      <label class="field"><span>Name</span><input class="input" bind:value={name} oninput={() => (name = clampRunes(name, maxTokenName))} placeholder="e.g. home-assistant" autocapitalize="none" spellcheck="false" /></label>
      <label class="field">
        <span>Access</span>
        <select class="input" bind:value={scope}>
          <option value="read">read</option>
          <option value="full">full</option>
        </select>
        <small class="dim">{scopeHints[scope]}</small>
      </label>
      {#if error}<Notice>{error}</Notice>{/if}
      <div class="actions">
        <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>Cancel</button>
        <button class="btn primary" disabled={busy || !name}>{busy ? 'Working…' : 'Create token'}</button>
      </div>
    </form>
  {/if}
</Dialog>

<style>
  .copy {
    display: flex;
    gap: 8px;
    margin: 12px 0;
  }

  .copy .input {
    flex: 1;
    min-width: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 13px;
  }

  small {
    font-size: 12px;
  }
</style>
