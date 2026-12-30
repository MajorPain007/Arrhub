<script lang="ts">
  import { picker } from '../lib/picker.ts';
  import { closeDecision } from '../lib/dialog.ts';
  import Conditions from './Conditions.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import ParseDialog from './ParseDialog.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { exportFormat, importFormat, type CustomFormat, type Spec } from '../lib/customformat.ts';
  import type { Instance } from '../lib/instances.ts';
  import type { ArrType } from '../lib/wanted.ts';
  import type { Failure } from '../lib/schema.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import { offer } from '../lib/pagetools.svelte.ts';

  let { instance }: { instance: Instance } = $props();
  let base = $derived(`/api/i/${instance.id}/api/v3/customformat`);

  let items = $state<CustomFormat[] | null>(null);
  let schema = $state<Spec[]>([]);
  let error = $state('');

  let open = $state(false);
  let editing = $state<CustomFormat | null>(null);
  let start = '';
  let failures = $state<Failure[]>([]);
  let message = $state('');
  let busy = $state(false);
  let discardOpen = $state(false);
  let removing = $state<CustomFormat | null>(null);
  let removeOpen = $state(false);

  let parseOpen = $state(false);
  let importOpen = $state(false);
  let importText = $state('');
  let importError = $state('');
  let exportOpen = $state(false);
  let exported = $state('');

  async function load() {
    try {
      const [list, specs] = await Promise.all([request<CustomFormat[]>('GET', base), schema.length ? Promise.resolve(schema) : request<Spec[]>('GET', `${base}/schema`)]);
      items = list;
      schema = specs;
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  function edit(cf: CustomFormat) {
    editing = $state.snapshot(cf) as CustomFormat;
    failures = [];
    message = '';
    start = JSON.stringify(current());
    open = true;
  }

  function current(): CustomFormat {
    return $state.snapshot(editing) as CustomFormat;
  }

  async function save() {
    busy = true;
    try {
      const cf = current();
      if (cf.id) await request('PUT', `${base}/${cf.id}`, cf);
      else await request('POST', base, cf);
      open = false;
      toast(t('arr.saved', { name: cf.name }));
      await load();
    } catch (e) {
      failures = e instanceof ApiError ? (e.failures as Failure[]) : [];
      message = failures.length ? '' : messageOf(e);
    } finally {
      busy = false;
    }
  }

  function cancel() {
    const d = closeDecision(busy, JSON.stringify(current()) !== start);
    if (d === 'ask') discardOpen = true;
    else if (d === 'close') open = false;
  }

  async function remove() {
    if (!removing?.id) return;
    await request('DELETE', `${base}/${removing.id}`);
    open = false;
    toast(t('arr.deleted', { name: removing.name }));
    await load();
  }

  function startImport() {
    importText = '';
    importError = '';
    importOpen = true;
  }

  function runImport() {
    try {
      const cf = importFormat(importText, schema);
      importOpen = false;
      edit(cf);
    } catch (e) {
      importError = messageOf(e);
    }
  }

  function showExport(cf: CustomFormat) {
    exported = exportFormat(cf);
    exportOpen = true;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(exported);
      toast(t('common.copied'));
    } catch {
      toast(t('cf.copyBlocked'));
    }
  }

  function clone(cf: CustomFormat) {
    edit({ ...cf, id: undefined, name: t('arr.copyOf', { name: cf.name }) });
  }

  const blank = (): CustomFormat => ({ name: '', includeCustomFormatWhenRenaming: false, specifications: [] });

  let manageOpen = $state(false);
  const pick = picker<number>();
  let picked = $state<number[]>([]);
  let rename = $state('');
  let manageError = $state('');
  let deleteManyOpen = $state(false);

  async function applyMany() {
    busy = true;
    try {
      await request('PUT', `${base}/bulk`, { ids: $state.snapshot(picked), includeCustomFormatWhenRenaming: rename === 'yes' });
      manageOpen = false;
      await load();
    } catch (e) {
      manageError = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function deleteMany() {
    await request('DELETE', `${base}/bulk`, { ids: $state.snapshot(picked) });
    manageOpen = false;
    await load();
  }

  offer(() => ({
    tools: [
      { label: t('parse.title'), icon: 'calculator', onclick: () => (parseOpen = true) },
      { label: t('cf.manage'), icon: 'manage', onclick: () => ((picked = []), (rename = ''), (manageError = ''), (manageOpen = true)) },
    ],
  }));
</script>

<section class="cards large">
<div class="bar">
  <h2>{t('section.customformat')}</h2>
  <button class="btn primary" onclick={() => edit(blank())}>{t('arr.add')}</button>
</div>

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('section.customformat'), error })}</Notice>
{:else if !items}
  <Skeleton rows={3} label={t('arr.loading', { name: t('section.customformat') })} />
{:else if items.length === 0}
  <p class="dim">{t('arr.empty')}</p>
{:else}
  <table class="list">
    <thead><tr><th>{t('common.name')}</th><th>{t('arr.conditions')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
    <tbody>
      {#each items as cf (cf.id)}
        <tr>
          <td data-label={t('common.name')}>{cf.name}</td>
          <td data-label={t('arr.conditions')}>{#each cf.specifications as s, n (n)}<span class="badge" class:err={s.required} class:info={s.negate && !s.required}>{s.name}</span>{/each}</td>
          <td class="end">
            <button class="btn small" aria-label={t('arr.editName', { title: cf.name })} onclick={() => edit(cf)}>{t('common.edit')}</button>
            <button class="btn small second" title={t('cf.export')} aria-label="{t('cf.export')} {cf.name}" onclick={() => showExport(cf)}><Icon name="export" /></button>
            <button class="btn small" title={t('cf.clone')} aria-label="{t('cf.clone')} {cf.name}" onclick={() => clone(cf)}><Icon name="clone" /></button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

</section>

<Dialog bind:open title={editing?.id ? t('arr.editName', { title: editing.name }) : t('cf.add')} {busy} onrequestclose={cancel}>
  {#if editing}
    <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
      <label class="field"><span>{t('common.name')}</span><input class="input" bind:value={editing.name} /></label>
      <div class="field"><label class="check"><input type="checkbox" bind:checked={editing.includeCustomFormatWhenRenaming} /> {t('cf.includeRename')}</label><small class="dim">{t('cf.includeHelp', { 'Custom Formats': '{Custom Formats}' })}</small></div>
      <Conditions bind:specs={editing.specifications} schemas={schema} kind="cf" original={instance.url} />
      {#each failures as f, i (i)}<Notice kind="error">{f.errorMessage}</Notice>{/each}
      {#if message}<Notice>{message}</Notice>{/if}
      <div class="actions">
        <span class="left group">
          {#if editing.id}<button type="button" class="btn danger" disabled={busy} onclick={() => ((removing = editing), (removeOpen = true))}>{t('common.delete')}</button>{/if}
          <button type="button" class="btn" disabled={busy} onclick={startImport}>{t('cf.import')}</button>
        </span>
        <button type="button" class="btn" disabled={busy} onclick={cancel}>{t('common.cancel')}</button>
        <button class="btn primary" disabled={busy}>{t('arr.save')}</button>
      </div>
    </form>
  {/if}
</Dialog>

<Dialog bind:open={importOpen} guard title={t('cf.importTitle')}>
  <label class="field"><span>{t('cf.json')}</span><textarea class="input" rows="10" bind:value={importText} spellcheck="false"></textarea></label>
  {#if importError}<Notice>{importError}</Notice>{/if}
  <div class="actions">
    <button class="btn" onclick={() => (importOpen = false)}>{t('common.cancel')}</button>
    <button class="btn primary" disabled={!importText.trim()} onclick={runImport}>{t('cf.import')}</button>
  </div>
</Dialog>

<Dialog bind:open={exportOpen} title={t('cf.exportTitle')}>
  <textarea class="input" rows="12" readonly aria-label={t('cf.exported')} value={exported}></textarea>
  <div class="actions">
    <button class="btn" onclick={() => (exportOpen = false)}>{t('common.close')}</button>
    <button class="btn primary" onclick={copy}>{t('common.copy')}</button>
  </div>
</Dialog>

<Dialog bind:open={manageOpen} title={t('cf.manageTitle')} wide {busy}>
  <table class="list">
    <thead><tr><th class="check-col"><span class="sr">{t('arr.select')}</span></th><th>{t('common.name')}</th><th>{t('cf.includeRename')}</th></tr></thead>
    <tbody>
      {#each items ?? [] as cf (cf.id)}
        <tr>
          <td class="check-col"><input type="checkbox" aria-label={t('arr.selectName', { name: cf.name })} checked={picked.includes(cf.id!)} onclick={(e) => (picked = pick(picked, items!.map((x) => x.id!), cf.id!, e.shiftKey))} /></td>
          <td data-label={t('common.name')}>{cf.name}</td>
          <td data-label={t('cf.includeRename')}>{t(cf.includeCustomFormatWhenRenaming ? 'arr.yes' : 'arr.no')}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  <label class="field">
    <span>{t('cf.includeRename')}</span>
    <select class="input" bind:value={rename}>
      <option value="">{t('prov.noChange')}</option>
      <option value="yes">{t('arr.yes')}</option>
      <option value="no">{t('arr.no')}</option>
    </select>
  </label>
  {#if manageError}<Notice>{manageError}</Notice>{/if}
  <div class="actions">
    <button type="button" class="btn danger left" disabled={busy || !picked.length} onclick={() => (deleteManyOpen = true)}>{t('common.delete')}</button>
    <button type="button" class="btn" disabled={busy} onclick={() => (manageOpen = false)}>{t('common.close')}</button>
    <button type="button" class="btn primary" disabled={busy || !picked.length || !rename} onclick={applyMany}>{t('prov.apply')}</button>
  </div>
</Dialog>

<ConfirmDialog bind:open={deleteManyOpen} title={t('cf.deleteMany')} label={t('common.delete')} danger onconfirm={deleteMany}>
  <p>{t('cf.deleteManyText', { count: picked.length })}</p>
</ConfirmDialog>

<ParseDialog bind:open={parseOpen} type={instance.type as ArrType} instance={instance.id} />

<ConfirmDialog bind:open={discardOpen} title={t('arr.discardTitle')} label={t('arr.discard')} danger onconfirm={async () => void (open = false)}>
  <p>{editing?.name ? t('arr.discardNamed', { name: editing.name }) : t('arr.discardText')}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={removeOpen} title={t('arr.deleteTitle', { title: removing?.name ?? '' })} label={t('common.delete')} danger onconfirm={remove}>
  <p>{t('cf.removeText', { instance: instance.name || instance.id })}</p>
</ConfirmDialog>

<style>
  .group {
    display: flex;
    gap: var(--s2);
  }

  textarea {
    font-family: ui-monospace, monospace;
    font-size: var(--fs-s);
  }

</style>
