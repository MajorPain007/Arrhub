<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { clampRunes } from '../lib/auth.ts';
  import { maxTokenName, type ApiToken, type Scope } from '../lib/tokens.ts';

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
      toast(t('token.copied'));
    } catch {
      copied = false;
      field?.select();
    }
  }
</script>

<Dialog bind:open {busy} guard title={token ? t('token.created') : t('token.create')}>
  {#if token}
    <Notice kind="info">{t('token.copyNow')}</Notice>
    <div class="copy">
      <input class="input" bind:this={field} readonly value={token} aria-label={t('token.label')} onfocus={(e) => e.currentTarget.select()} />
      <button class="btn primary" onclick={copy}>{copied ? t('common.copied') : t('common.copy')}</button>
    </div>
    {#if copied === false}<Notice>{t('token.copyBlocked')}</Notice>{/if}
    <div class="actions"><button class="btn" onclick={() => (open = false)}>{t('common.done')}</button></div>
  {:else}
    <form onsubmit={submit} novalidate>
      <label class="field"><span>{t('common.name')}</span><input class="input" bind:value={name} oninput={() => (name = clampRunes(name, maxTokenName))} placeholder={t('token.namePlaceholder')} autocapitalize="none" spellcheck="false" /></label>
      <label class="field">
        <span>{t('settings.col.access')}</span>
        <select class="input" bind:value={scope}>
          <option value="read">{t('token.read')}</option>
          <option value="full">{t('token.full')}</option>
        </select>
        <small class="dim">{t(`token.scope.${scope}`)}</small>
      </label>
      {#if error}<Notice>{error}</Notice>{/if}
      <div class="actions">
        <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>{t('common.cancel')}</button>
        <button class="btn primary" disabled={busy || !name}>{busy ? t('common.working') : t('settings.createToken')}</button>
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
