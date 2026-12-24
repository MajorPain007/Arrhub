<script lang="ts">
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { shortOf } from '../lib/apps.ts';
  import { t } from '../lib/i18n.ts';
  import { keyKept, typeLabels, urlExample, type Diag, type Instance, type InstanceCheck } from '../lib/instances.ts';

  let { open = $bindable(false), editing, onsaved }: { open?: boolean; editing: Instance | null; onsaved: () => Promise<void> } = $props();
  let id = $state('');
  let type = $state('sonarr');
  let name = $state('');
  let short = $state('');
  let url = $state('');
  let apiKey = $state('');
  let hideCalendar = $state(false);
  let hideDashboard = $state(false);
  let stored = $state<{ id: string; url: string } | null>(null);
  let check = $state<InstanceCheck | null>(null);
  let error = $state('');
  let busy = $state(false);

  $effect(() => {
    if (!open) return;
    id = editing?.id ?? '';
    type = editing?.type ?? 'sonarr';
    name = editing?.name ?? '';
    short = editing?.short ?? '';
    url = editing?.url ?? '';
    hideCalendar = editing?.hideCalendar ?? false;
    hideDashboard = editing?.hideDashboard ?? false;
    apiKey = error = '';
    stored = editing ? { id: editing.id, url: editing.url } : null;
    check = null;
  });

  let keepsKey = $derived(stored !== null && apiKey === '' && keyKept(stored.url, url));

  async function save(test: boolean) {
    busy = true;
    error = '';
    check = null;
    try {
      const body = { id, type, name, short, url, apiKey, hideCalendar, hideDashboard };
      if (stored) await request('PUT', `/api/instances/${stored.id}`, body);
      else await request('POST', '/api/instances', body);
      id = stored?.id ?? id.toLowerCase();
      stored = { id, url };
      apiKey = '';
      await onsaved();
      if (!test) {
        open = false;
        return;
      }
      const diag = await request<Diag>('GET', '/api/diag');
      check = diag.instances.find((i) => i.id === stored?.id) ?? null;
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    save(false);
  }
</script>

<Dialog bind:open {busy} guard title={stored ? t('instance.edit', { id: stored.id }) : t('settings.addInstance')}>
  <form onsubmit={submit} novalidate>
    <div class="row">
      <label class="field"><span>{t('settings.col.type')}</span>
        <select class="input" bind:value={type}>
          {#each Object.entries(typeLabels) as [value, label] (value)}<option {value}>{label}</option>{/each}
        </select>
      </label>
      <label class="field"><span>ID</span><input class="input" bind:value={id} disabled={stored !== null} placeholder={t('instance.idExample', { type })} autocapitalize="none" spellcheck="false" /></label>
    </div>
    <div class="row">
      <label class="field"><span>{t('common.name')}</span><input class="input" bind:value={name} placeholder={t('instance.nameHint')} /></label>
      <label class="field"><span>{t('instance.short')}</span><input class="input" bind:value={short} maxlength="3" placeholder={shortOf({ id: id.toLowerCase(), name, short: '' })} /></label>
    </div>
    <label class="field"><span>URL</span><input class="input" type="url" bind:value={url} placeholder={urlExample(type)} autocapitalize="none" spellcheck="false" /></label>
    <label class="field">
      <span>{t('instance.apiKey')}</span>
      <input class="input" type="password" bind:value={apiKey} autocomplete="off" placeholder={keepsKey ? t('instance.keyKept') : ''} />
      {#if stored && apiKey === '' && !keepsKey}
        <small class="warn">{t('instance.keyAgain')}</small>
      {:else}
        <small class="dim">{t('instance.keyWhere')}{stored ? ` ${t('instance.keyLeave')}` : ''}</small>
      {/if}
    </label>
    {#if error}<Notice>{error}</Notice>{/if}
    {#if check?.reachable}
      <Notice kind="ok">{t('instance.connected', { version: check.version, ms: check.responseMs })}</Notice>
    {:else if check}
      <Notice>{t('instance.unreachable', { error: check.error })}</Notice>
    {/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>{check ? t('common.close') : t('common.cancel')}</button>
      <button type="button" class="btn" disabled={busy} onclick={() => save(true)}>{busy ? t('common.working') : t('instance.saveTest')}</button>
      <button class="btn primary" disabled={busy}>{t('instance.save')}</button>
    </div>
  </form>
</Dialog>

<style>
  .row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0 12px;
  }

  small {
    font-size: 12px;
  }

  .warn {
    color: var(--warn);
  }

  @media (max-width: 480px) {
    .row {
      grid-template-columns: 1fr;
    }
  }
</style>
