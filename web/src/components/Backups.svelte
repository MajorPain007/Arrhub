<script lang="ts">
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { saveFile } from '../lib/save.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { apiBase, backupPath, bytesText, commandCall, whenText } from '../lib/system.ts';

  type Backup = { id: number; name: string; type: string; size: number; time: string };

  let { instance }: { instance: Instance } = $props();
  let base = $derived(apiBase(instance.id, instance.type));

  let items = $state<Backup[] | null>(null);
  let error = $state('');
  let busy = $state(false);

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

  load();
</script>

<div class="bar">
  <h2>Backups</h2>
  <button class="btn primary" disabled={busy} onclick={create}>{busy ? 'Working…' : 'Create backup'}</button>
</div>
<p class="dim">A backup contains the settings of the app, including its API key. Keep the file safe.</p>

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
          <td data-label="Size">{bytesText(b.size)}</td>
          <td data-label="Created">{whenText(b.time)}</td>
          <td class="end"><button class="btn small" onclick={() => download(b)}>Download</button></td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<style>
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
