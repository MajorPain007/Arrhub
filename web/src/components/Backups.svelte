<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { saveFile } from '../lib/save.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import { offer } from '../lib/pagetools.svelte.ts';
  import { sizeText } from '../lib/format.ts';
  import { apiBase, backupPath, backupType, commandCall, deleteBackupCall, powerCall, restoreCall, restoreUploadPath, restoreVerdict, uploadProblem, whenText } from '../lib/system.ts';

  type Backup = { id: number; name: string; type: string; size: number; time: string };

  let { instance }: { instance: Instance } = $props();
  let base = $derived(apiBase(instance.id, instance.type));

  let items = $state<Backup[] | null>(null);
  let error = $state('');
  let busy = $state(false);
  let restoring = $state<Backup | null>(null);
  let restoreOpen = $state(false);
  let removing = $state<Backup | null>(null);
  let removeOpen = $state(false);
  let upload = $state<File | null>(null);
  let uploadOpen = $state(false);
  let after = $state<{ kind: 'wait' | 'ok' | 'key' | 'lost'; text: string } | null>(null);
  let picker: HTMLInputElement;
  let gone = false;

  $effect(() => () => (gone = true));
  let waiting = $derived(after?.kind === 'wait');

  async function load() {
    try {
      items = await request<Backup[]>('GET', `${base}/system/backup`);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  async function create() {
    busy = true;
    try {
      const c = commandCall(base, 'backup');
      await request(c.method, c.path, c.body);
      toast(t('backup.started'));
      for (let i = 0; i < 30 && !gone; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        const before = items?.length ?? 0;
        await load();
        if ((items?.length ?? 0) > before) break;
      }
    } catch (e) {
      toast(t('backup.startFailed', { error: messageOf(e) }));
    } finally {
      busy = false;
    }
  }

  async function download(b: Backup) {
    try {
      await saveFile(backupPath(instance.id, b), b.name);
    } catch (e) {
      toast(t('backup.downloadFailed', { name: b.name, error: messageOf(e) }));
    }
  }

  const startOf = async () => (await request<{ startTime: string }>('GET', `${base}/system/status`)).startTime;

  async function restore() {
    const before = await startOf();
    const c = restoreCall(base, restoring!.id);
    await request(c.method, c.path);
    void restart(before);
  }

  async function restoreUpload() {
    const before = await startOf();
    const form = new FormData();
    form.append('file', upload!);
    try {
      await request('POST', restoreUploadPath(base), form);
    } catch (e) {
      throw e instanceof ApiError && e.status === 413 ? new ApiError(413, t('backup.uploadTooLarge')) : e;
    }
    void restart(before);
  }

  function outcome(kind: 'ok' | 'key' | 'lost', text: string) {
    after = { kind, text };
    if (gone) toast(`${instance.name}: ${text}`);
  }

  async function restart(before: string) {
    after = { kind: 'wait', text: t('backup.wait') };
    try {
      const c = powerCall(instance.id, instance.type, 'restart');
      await request(c.method, c.path);
    } catch (e) {
      outcome('lost', t('backup.noRestart', { error: messageOf(e) }));
      return;
    }
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      let status = 200;
      let started = '';
      try {
        started = await startOf();
      } catch (e) {
        status = e instanceof ApiError ? e.status : 0;
      }
      const verdict = restoreVerdict(status);
      if (verdict === 'ok' && started !== before) {
        outcome('ok', t('backup.ok'));
        await load();
        return;
      }
      if (verdict === 'key') {
        outcome('key', t('backup.key'));
        return;
      }
    }
    outcome('lost', t('backup.lost'));
  }

  async function remove() {
    const c = deleteBackupCall(base, removing!.id);
    await request(c.method, c.path);
    toast(t('arr.deleted', { name: removing!.name }));
    await load();
  }

  function picked(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0] ?? null;
    e.currentTarget.value = '';
    if (!file) return;
    const problem = uploadProblem(file);
    if (problem) return void toast(problem);
    upload = file;
    uploadOpen = true;
  }

  load();

  offer(() => ({
    tools: [
      { label: t('backup.create'), icon: 'save', disabled: busy || waiting, onclick: create },
      { label: t('backup.restoreFile'), icon: 'history', disabled: busy || waiting, onclick: () => picker.click() },
    ],
  }));
</script>

<div class="bar tools">
  <h2>{t('backup.title')}</h2>
  <button class="btn" disabled={busy || waiting} onclick={() => picker.click()}>{t('backup.restoreFile')}</button>
  <button class="btn primary" disabled={busy || waiting} onclick={create}>{busy ? t('common.working') : t('backup.create')}</button>
  <input bind:this={picker} class="file" type="file" accept=".zip,application/zip" aria-label={t('backup.file')} onchange={picked} />
</div>
<p class="dim">{t('backup.intro')}</p>

{#if after}<Notice kind={after.kind === 'ok' ? 'ok' : after.kind === 'wait' ? 'info' : 'error'}>{after.text}</Notice>{/if}

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('backup.title'), error })}</Notice>
{:else if !items}
  <Skeleton rows={3} label={t('arr.loading', { name: t('backup.title') })} />
{:else if items.length === 0}
  <p class="dim">{t('backup.none')}</p>
{:else}
  <table class="list">
    <thead><tr><th>{t('common.name')}</th><th>{t('arr.type')}</th><th>{t('backup.size')}</th><th>{t('backup.created')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
    <tbody>
      {#each items as b (b.id)}
        <tr>
          <td class="long" data-label={t('common.name')}>{b.name}</td>
          <td data-label={t('arr.type')}>{backupType(b.type)}</td>
          <td data-label={t('backup.size')}>{sizeText(b.size)}</td>
          <td data-label={t('backup.created')}>{whenText(b.time)}</td>
          <td class="end">
            <button class="btn small" onclick={() => download(b)}>{t('backup.download')}</button>
            <button class="btn small" disabled={waiting} onclick={() => ((restoring = b), (restoreOpen = true))}>{t('backup.restore')}</button>
            <button class="btn small danger" disabled={waiting} onclick={() => ((removing = b), (removeOpen = true))}>{t('common.delete')}</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<ConfirmDialog bind:open={restoreOpen} title={t('backup.restoreTitle', { name: restoring?.name ?? '' })} label={t('backup.restore')} danger onconfirm={restore}>
  <p>{t('backup.restoreText', { instance: instance.name || instance.id })}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={uploadOpen} title={t('backup.restoreTitle', { name: upload?.name ?? '' })} label={t('backup.restore')} danger onconfirm={restoreUpload}>
  <p>{t('backup.uploadText', { instance: instance.name || instance.id })}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={removeOpen} title={t('arr.deleteTitle', { name: removing?.name ?? '' })} label={t('common.delete')} danger onconfirm={remove}>
  <p>{t('backup.removeText', { instance: instance.name || instance.id })}</p>
</ConfirmDialog>

<style>
  .file {
    display: none;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
