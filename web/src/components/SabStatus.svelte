<script lang="ts">
  import Notice from './Notice.svelte';
  import SabRestart from './SabRestart.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { sizeText } from '../lib/format.ts';
  import { hrefFor } from '../lib/router.ts';
  import { queueCall, statsCall } from '../lib/sab.ts';

  type Stats = { total: number; month: number; week: number; day: number; servers: Record<string, { total: number; month: number; week: number; day: number }> };
  type Queue = { version: string; status: string; paused: boolean; speed: string; diskspace1_norm: string; diskspace2_norm: string; diskspacetotal1: string; diskspacetotal2: string; have_warnings: string; cache_size: string; quota: string; have_quota: boolean; left_quota: string };

  let { instance }: { instance: string } = $props();
  let queue = $state<Queue | null>(null);
  let stats = $state<Stats | null>(null);
  let error = $state('');

  async function load() {
    try {
      queue = (await request<{ queue: Queue }>('GET', queueCall(instance).path)).queue;
      stats = await request<Stats>('GET', statsCall(instance).path);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();
</script>

<div class="bar">
  <h2>Status</h2>
  <div class="actions"><SabRestart {instance} /></div>
</div>

{#if error}
  <Notice>The status could not be loaded: {error}</Notice>
{:else if !queue || !stats}
  <Skeleton rows={4} label="Loading Status…" />
{:else}
  <dl class="facts">
    <dt>Version</dt><dd>{queue.version}</dd>
    <dt>Status</dt><dd>{queue.paused ? 'Paused' : queue.status}</dd>
    <dt>Speed</dt><dd>{queue.speed}B/s</dd>
    <dt>Free space, temporary folder</dt><dd>{queue.diskspace1_norm} of {queue.diskspacetotal1} GB</dd>
    <dt>Free space, completed folder</dt><dd>{queue.diskspace2_norm} of {queue.diskspacetotal2} GB</dd>
    <dt>Article cache</dt><dd>{queue.cache_size}</dd>
    {#if queue.have_quota}<dt>Quota left</dt><dd>{queue.left_quota} of {queue.quota}</dd>{/if}
    <dt>Warnings</dt>
    <dd>{queue.have_warnings} <a href={hrefFor({ page: 'app', id: instance, area: 'system', sub: 'logs' })}>Show warnings</a></dd>
  </dl>

  <h3>Downloaded</h3>
  <table class="list">
    <thead><tr><th>Server</th><th>Today</th><th>Week</th><th>Month</th><th>Total</th></tr></thead>
    <tbody>
      {#each Object.entries(stats.servers) as [name, s] (name)}
        <tr>
          <td data-label="Server">{name}</td>
          <td data-label="Today">{sizeText(s.day)}</td>
          <td data-label="Week">{sizeText(s.week)}</td>
          <td data-label="Month">{sizeText(s.month)}</td>
          <td data-label="Total">{sizeText(s.total)}</td>
        </tr>
      {/each}
      <tr>
        <td data-label="Server"><strong>All servers</strong></td>
        <td data-label="Today">{sizeText(stats.day)}</td>
        <td data-label="Week">{sizeText(stats.week)}</td>
        <td data-label="Month">{sizeText(stats.month)}</td>
        <td data-label="Total">{sizeText(stats.total)}</td>
      </tr>
    </tbody>
  </table>
  <p class="dim">The full log of SABnzbd is not shown in arrhub because it contains parts of the API keys. Warnings and errors are on the Logs page.</p>
{/if}

<style>
  .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s1) var(--s4);
    margin-bottom: var(--s4);
  }

  dt {
    color: var(--dim);
  }

  h3 {
    margin: var(--s4) 0 var(--s2);
    font-size: var(--fs-m);
  }

  @media (max-width: 480px) {
    .facts {
      grid-template-columns: 1fr;
    }
  }
</style>
