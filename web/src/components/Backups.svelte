<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { saveFile } from '../lib/save.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { sizeText } from '../lib/format.ts';
  import { apiBase, backupPath, commandCall, deleteBackupCall, restartCall, restoreCall, restoreUploadPath, restoreVerdict, uploadProblem, whenText } from '../lib/system.ts';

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
      const c = commandCall(base, 'Backup');
      await request(c.method, c.path, c.body);
      toast('Backup started');
      for (let i = 0; i < 30 && busy; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        const before = items?.length ?? 0;
        await load();
        if ((items?.length ?? 0) > before) break;
      }
    } catch (e) {
      toast(`The backup could not be started: ${messageOf(e)}`);
    } finally {
      busy = false;
    }
  }

  async function download(b: Backup) {
    try {
      await saveFile(backupPath(instance.id, b), b.name);
    } catch (e) {
      toast(`${b.name} could not be downloaded: ${messageOf(e)}`);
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
      throw e instanceof ApiError && e.status === 413 ? new ApiError(413, 'The file is too large for arrhub, restore it in the app itself.') : e;
    }
    void restart(before);
  }

  async function restart(before: string) {
    after = { kind: 'wait', text: 'The backup is restored. The app restarts to load it, arrhub waits for it…' };
    try {
      const c = restartCall(base);
      await request(c.method, c.path);
    } catch (e) {
      after = { kind: 'lost', text: `The backup is stored but the app could not be restarted: ${messageOf(e)}. Restart it in the app, otherwise the backup is loaded at its next start.` };
      return;
    }
    for (let i = 0; i < 30 && !gone; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      let status = 200;
      let started = '';
      try {
        started = await startOf();
      } catch (e) {
        status = e instanceof ApiError ? e.status : 0;
      }
      if (gone) return;
      const verdict = restoreVerdict(status);
      if (verdict === 'ok' && started !== before) {
        after = { kind: 'ok', text: 'The backup is restored and the app is running again.' };
        await load();
        return;
      }
      if (verdict === 'key') {
        after = { kind: 'key', text: "The app no longer accepts the API key arrhub has. Open the app, copy its new API key and enter it for this instance in arrhub. arrhub does not change keys itself." };
        return;
      }
    }
    if (!gone) after = { kind: 'lost', text: 'The app did not come back within 90 seconds. Check whether it is running.' };
  }

  async function remove() {
    const c = deleteBackupCall(base, removing!.id);
    await request(c.method, c.path);
    toast(`${removing!.name} deleted`);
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
</script>

<div class="bar">
  <h2>Backups</h2>
  <button class="btn" disabled={busy || waiting} onclick={() => picker.click()}>Restore backup</button>
  <button class="btn primary" disabled={busy || waiting} onclick={create}>{busy ? 'Working…' : 'Create backup'}</button>
  <input bind:this={picker} class="file" type="file" accept=".zip,application/zip" aria-label="Backup file to restore" onchange={picked} />
</div>
<p class="dim">A backup contains the settings of the app, including its API key. Keep the file safe. arrhub passes uploads up to 10 MB; restore larger backups in the app itself.</p>

{#if after}<Notice kind={after.kind === 'ok' ? 'ok' : after.kind === 'wait' ? 'info' : 'error'}>{after.text}</Notice>{/if}

{#if error}
  <Notice>The backups could not be loaded: {error}</Notice>
{:else if !items}
  <Skeleton rows={3} label="Loading the backups…" />
{:else if items.length === 0}
  <p class="dim">No backups yet.</p>
{:else}
  <table class="list">
    <thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Created</th><th class="end"><span class="sr">Actions</span></th></tr></thead>
    <tbody>
      {#each items as b (b.id)}
        <tr>
          <td data-label="Name">{b.name}</td>
          <td data-label="Type">{b.type}</td>
          <td data-label="Size">{sizeText(b.size)}</td>
          <td data-label="Created">{whenText(b.time)}</td>
          <td class="end">
            <button class="btn small" onclick={() => download(b)}>Download</button>
            <button class="btn small" disabled={waiting} onclick={() => ((restoring = b), (restoreOpen = true))}>Restore</button>
            <button class="btn small danger" disabled={waiting} onclick={() => ((removing = b), (removeOpen = true))}>Delete</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<ConfirmDialog bind:open={restoreOpen} title="Restore {restoring?.name}?" label="Restore" danger onconfirm={restore}>
  <p>The settings and the database of {instance.name || instance.id} are replaced by this backup, including its API key. The app restarts. If the key in the backup differs, arrhub cannot reach the app until you enter the new key.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={uploadOpen} title="Restore {upload?.name}?" label="Restore" danger onconfirm={restoreUpload}>
  <p>The settings and the database of {instance.name || instance.id} are replaced by the uploaded file, including its API key. The app restarts. If the key in the file differs, arrhub cannot reach the app until you enter the new key.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={removeOpen} title="Delete {removing?.name}?" label="Delete" danger onconfirm={remove}>
  <p>The backup file is removed from {instance.name || instance.id}.</p>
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
