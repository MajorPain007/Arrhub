<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Notice from '../components/Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { typeLabels, type Diag } from '../lib/instances.ts';
  import { hrefFor } from '../lib/router.ts';

  let diag = $state<Diag | null>(null);
  let error = $state('');
  let busy = $state(false);
  let reachable = $derived(diag?.instances.filter((i) => i.reachable).length ?? 0);

  async function load() {
    busy = true;
    error = '';
    try {
      diag = await request<Diag>('GET', '/api/diag');
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }

  load();
</script>

<section>
  <div class="bar">
    <h2>
      {#if diag}{reachable} of {diag.instances.length} instances reachable{:else}Instances{/if}
    </h2>
    <button class="btn" disabled={busy} onclick={load}><Icon name="refresh" size={16} />{busy ? 'Checking…' : 'Check again'}</button>
  </div>
  {#if error}<Notice>Diagnostics could not be loaded: {error}</Notice>{/if}
  {#if !diag}
    {#if busy}<Skeleton rows={4} label="Checking all instances…" />{/if}
  {:else}
    {#each diag.notices as n (n)}<Notice kind="info">{n}</Notice>{/each}
    {#if diag.instances.length === 0}
      <p class="dim">No instances configured.</p>
    {:else}
      <table class="list" class:stale={busy}>
        <thead><tr><th>Instance</th><th>Type</th><th>Status</th><th>Version</th><th>Response</th><th>Error</th></tr></thead>
        <tbody>
          {#each diag.instances as i (i.id)}
            <tr>
              <td data-label="Instance"><a href={hrefFor({ page: 'instance', id: i.id })}>{i.name || i.id}</a></td>
              <td data-label="Type">{typeLabels[i.type]}</td>
              <td data-label="Status">{#if i.reachable}<span class="badge ok">reachable</span>{:else}<span class="badge err">error</span>{/if}</td>
              <td data-label="Version">{i.version || '–'}</td>
              <td data-label="Response">{i.responseMs} ms</td>
              <td data-label="Error" class:err={i.error}>
                <div>
                  {i.error || '–'}
                  {#if i.detail}<details><summary>Details</summary><code>{i.detail}</code></details>{/if}
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
</section>

{#if diag}
  <section>
    <div class="bar"><h2>Blocked addresses</h2></div>
    {#if diag.locks.length === 0}
      <p class="dim">No address is blocked after failed logins or wrong API tokens.</p>
    {:else}
      <table class="list">
        <thead><tr><th>Address</th><th>Blocked for</th><th>Remaining</th></tr></thead>
        <tbody>
          {#each diag.locks as l (l.kind + l.ip)}
            <tr>
              <td data-label="Address">{l.ip === 'all' ? 'all addresses' : l.ip}</td>
              <td data-label="Blocked for">{l.kind === 'login' ? 'Login' : 'API tokens'}</td>
              <td data-label="Remaining">{l.seconds} s</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </section>

  <section>
    <div class="bar"><h2>arrhub</h2></div>
    <dl>
      <dt>Version</dt><dd>{diag.version}</dd>
      <dt>Login mode</dt><dd>{diag.loginMode}</dd>
      <dt>Config file</dt><dd>{diag.configPath}</dd>
      <dt>Your address</dt><dd>{diag.client.address}</dd>
      <dt>Connected from</dt><dd>{diag.client.peer}</dd>
      <dt>Trusted proxies</dt><dd>{diag.trustedProxies.join(', ') || 'none'}</dd>
    </dl>
  </section>
{/if}

<style>
  section {
    max-width: 1100px;
    margin-bottom: 24px;
  }

  section :global(.notice) {
    margin-bottom: 8px;
  }

  .err {
    color: var(--err);
  }

  details {
    color: var(--dim);
    font-size: 13px;
  }

  summary {
    line-height: var(--tap);
    cursor: pointer;
  }

  code {
    overflow-wrap: anywhere;
  }

  .stale {
    opacity: 0.6;
  }

  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 4px 16px;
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
