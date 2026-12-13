<script lang="ts">
  import { safeLink } from '../lib/url.ts';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Health } from '../lib/health.ts';
  import type { Instance } from '../lib/instances.ts';
  import { sizeText } from '../lib/format.ts';
  import { apiBase, whenText } from '../lib/system.ts';

  type Disk = { path: string; label: string; freeSpace: number; totalSpace: number };

  let { instance }: { instance: Instance } = $props();
  let base = $derived(apiBase(instance.id, instance.type));

  let status = $state<Record<string, unknown> | null>(null);
  let health = $state<Health[]>([]);
  let disks = $state<Disk[]>([]);
  let error = $state('');

  async function load() {
    try {
      [status, health, disks] = await Promise.all([
        request<Record<string, unknown>>('GET', `${base}/system/status`),
        request<Health[]>('GET', `${base}/health`),
        request<Disk[]>('GET', `${base}/diskspace`),
      ]);
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  let rows = $derived(
    status
      ? [
          ['Version', status.version],
          ['Package', status.packageVersion],
          ['Branch', status.branch],
          ['Started', whenText(status.startTime as string)],
          ['Runtime', `${status.runtimeName ?? ''} ${status.runtimeVersion ?? ''}`.trim()],
          ['OS', `${status.osName ?? ''} ${status.osVersion ?? ''}`.trim()],
          ['Database', `${status.databaseType ?? ''} ${status.databaseVersion ?? ''}`.trim()],
          ['Docker', status.isDocker ? 'yes' : 'no'],
          ['App data', status.appData],
        ].filter((r) => r[1])
      : [],
  );
</script>

<div class="bar"><h2>System</h2></div>

{#if error}
  <Notice>The system information could not be loaded: {error}</Notice>
{:else if !status}
  <Skeleton rows={5} label="Loading the system information…" />
{:else}
  <h3>Health</h3>
  {#if health.length === 0}
    <Notice kind="ok">No issues.</Notice>
  {:else}
    <ul class="issues">
      {#each health as h, i (i)}
        <li class:err={h.type.toLowerCase() === 'error'}>
          <span class="badge" class:err={h.type.toLowerCase() === 'error'}>{h.type}</span>
          {h.message}
          {#if h.wikiUrl}{#if safeLink(h.wikiUrl)}<a href={safeLink(h.wikiUrl)} target="_blank" rel="noopener noreferrer">More</a>{:else}More{/if}{/if}
        </li>
      {/each}
    </ul>
  {/if}

  <h3>Status</h3>
  <dl class="facts">
    {#each rows as [k, v] (k)}<dt>{k}</dt><dd>{v}</dd>{/each}
  </dl>

  <h3>Disk space</h3>
  {#if disks.length === 0}
    <p class="dim">No disks reported.</p>
  {:else}
    <table class="list">
      <thead><tr><th>Path</th><th>Free</th><th>Total</th></tr></thead>
      <tbody>
        {#each disks as d, n (n)}
          <tr>
            <td data-label="Path">{d.path}{d.label ? ` (${d.label})` : ''}</td>
            <td data-label="Free">{sizeText(d.freeSpace)}</td>
            <td data-label="Total">{sizeText(d.totalSpace)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
{/if}

<style>
  h3 {
    margin: var(--s4) 0 var(--s2);
  }

  .issues {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .issues li {
    padding: var(--s2) 0;
    border-bottom: 1px solid var(--line2);
    overflow-wrap: anywhere;
  }

  .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s1) var(--s4);
    margin: 0;
  }

  dt {
    color: var(--dim);
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>
