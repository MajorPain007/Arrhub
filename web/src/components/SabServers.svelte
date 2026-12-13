<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { sizeText } from '../lib/format.ts';
  import { clearServerCounters, dailySeries, deleteCall, lastDays, listOf, retypeHint, statsCall, sabRun, sectionCall, serverCall, serverDraftOf, serverTestCall, serverVerify, testResult, type ServerDraft } from '../lib/sab.ts';
  import { toast } from '../lib/toast.svelte.ts';

  type Server = Record<string, unknown>;

  let { instance }: { instance: string } = $props();
  let servers = $state<Server[] | null>(null);
  let error = $state('');
  let open = $state(false);
  let name = $state('');
  let draft = $state<ServerDraft>(serverDraftOf());
  let hasPassword = $state(false);
  let message = $state('');
  let retype = $state('');
  let tested = $state<{ ok: boolean; message: string } | null>(null);
  let busy = $state(false);
  let removing = $state<Server | null>(null);
  let removeOpen = $state(false);
  let stats = $state<Record<string, { day: number; total: number; daily?: Record<string, number> }>>({});
  let range = $state(lastDays(new Date()));
  let charts = $derived((servers ?? []).map((s) => ({ name: String(s.displayname || s.name), days: dailySeries(stats[String(s.name)]?.daily, range.start, range.end) })));
  let peak = $derived(Math.max(1, ...charts.flatMap((c) => c.days.map((d) => d.bytes))));
  let clearing = $state<Server | null>(null);
  let clearOpen = $state(false);

  async function load() {
    try {
      servers = listOf(await sabRun(sectionCall(instance, 'servers')), 'servers');
      error = '';
      stats = (await request<{ servers?: typeof stats }>('GET', statsCall(instance).path)).servers ?? {};
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  function edit(s?: Server) {
    name = s ? String(s.name) : '';
    draft = serverDraftOf(s);
    hasPassword = !!s?.password;
    message = '';
    retype = '';
    tested = null;
    open = true;
  }

  async function save() {
    busy = true;
    message = '';
    retype = '';
    try {
      await sabRun(serverCall(instance, $state.snapshot(draft), name));
      open = false;
      toast('Server saved');
      await load();
    } catch (e) {
      retype = retypeHint(e);
      message = retype ? '' : messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function test() {
    busy = true;
    tested = null;
    retype = '';
    try {
      const a = await sabRun<{ value?: unknown }>(serverTestCall(instance, $state.snapshot(draft), name));
      tested = testResult(a.value);
    } catch (e) {
      retype = retypeHint(e);
      tested = retype ? null : { ok: false, message: messageOf(e) };
    } finally {
      busy = false;
    }
  }

  async function clearCounters() {
    await clearServerCounters(instance, String(clearing!.name));
    toast(`Counters of ${clearing!.displayname || clearing!.name} reset`);
    await load();
  }

  async function remove() {
    await sabRun(deleteCall(instance, 'servers', String(removing!.name)));
    toast(`${removing!.displayname || removing!.name} deleted`);
    await load();
  }
</script>

<div class="bar">
  <h2>Servers</h2>
  <button class="btn primary" onclick={() => edit()}>Add Server</button>
</div>

{#if error}
  <Notice>Servers could not be loaded: {error}</Notice>
{:else if !servers}
  <Skeleton rows={3} label="Loading Servers…" />
{:else if servers.length === 0}
  <p class="dim">No servers yet. SABnzbd cannot download without one.</p>
{:else}
  <table class="list">
    <thead><tr><th>Server</th><th>Address</th><th>Connections</th><th>Downloaded</th><th>Status</th><th class="end"><span class="sr">Actions</span></th></tr></thead>
    <tbody>
      {#each servers as s (s.name)}
        <tr>
          <td data-label="Server">{s.displayname || s.name}</td>
          <td data-label="Address">{s.host}:{s.port}{s.ssl ? ' (SSL)' : ''}</td>
          <td data-label="Connections">{s.connections}</td>
          <td data-label="Downloaded">{sizeText(stats[String(s.name)]?.day ?? 0)} today, {sizeText(stats[String(s.name)]?.total ?? 0)} total</td>
          <td data-label="Status"><span class="badge" class:err={!s.enable}>{s.enable ? 'Enabled' : 'Disabled'}</span></td>
          <td class="end">
            <button class="btn small" onclick={() => edit(s)}>Edit</button>
            <button class="btn small" onclick={() => ((clearing = s), (clearOpen = true))}>Reset counters</button>
            <button class="btn small danger" onclick={() => ((removing = s), (removeOpen = true))}>Delete</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>

  <div class="bar">
    <h3>Daily downloads</h3>
    <label class="field"><span>From</span><input class="input" type="date" bind:value={range.start} /></label>
    <label class="field"><span>To</span><input class="input" type="date" bind:value={range.end} /></label>
  </div>
  {#each charts as c (c.name)}
    <figure class="chart">
      <figcaption>{c.name} <span class="dim">· {sizeText(c.days.reduce((n, d) => n + d.bytes, 0))}, most on one day {sizeText(Math.max(0, ...c.days.map((d) => d.bytes)))}</span></figcaption>
      <svg viewBox="0 0 {Math.max(1, c.days.length) * 10} 60" preserveAspectRatio="none" role="img" aria-label="{c.name}: downloaded per day from {range.start} to {range.end}">
        <line class="base" x1="0" y1="60" x2={c.days.length * 10} y2="60" />
        {#each c.days as d, i (d.date)}
          <g>
            <title>{d.date}: {sizeText(d.bytes)}</title>
            <rect class="hit" x={i * 10} y="0" width="10" height="60" />
            {#if d.bytes > 0}<rect class="day" x={i * 10 + 1} y={60 - Math.max(1, (d.bytes / peak) * 60)} width="8" height={Math.max(1, (d.bytes / peak) * 60)} rx="1" />{/if}
          </g>
        {/each}
      </svg>
    </figure>
  {/each}
{/if}

<Dialog bind:open title={name ? `Edit ${draft.displayname || name}` : 'Add Server'} {busy}>
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    <div class="field"><label for="srv-displayname">Server name</label><input id="srv-displayname" class="input" bind:value={draft.displayname as string} autocomplete="off" /></div>
    <div class="field"><label for="srv-host">Host</label><input id="srv-host" class="input" bind:value={draft.host as string} autocomplete="off" autocapitalize="none" spellcheck="false" /></div>
    <div class="field"><label for="srv-port">Port</label><input id="srv-port" class="input" type="number" bind:value={draft.port as string} /></div>
    <div class="field"><label for="srv-username">Username</label><input id="srv-username" class="input" bind:value={draft.username as string} autocomplete="off" autocapitalize="none" /></div>
    <div class="field">
      <label for="srv-password">Password</label>
      <input id="srv-password" class="input" type="password" autocomplete="new-password" placeholder={hasPassword ? 'Saved, empty keeps it' : ''} aria-invalid={retype ? 'true' : undefined} aria-describedby={retype ? 'srv-password-hint' : undefined} bind:value={draft.password as string} />
      {#if retype}<small id="srv-password-hint" class="error">{retype}</small>{/if}
    </div>
    <div class="field"><label for="srv-connections">Connections</label><input id="srv-connections" class="input" type="number" bind:value={draft.connections as string} /></div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.ssl as boolean} /> SSL</label></div>
    <div class="field">
      <label for="srv-verify">Certificate verification</label>
      <select id="srv-verify" class="input" bind:value={draft.ssl_verify}>
        {#each serverVerify as o (o.value)}<option value={o.value}>{o.name}</option>{/each}
      </select>
    </div>
    <div class="field"><label for="srv-timeout">Timeout in seconds</label><input id="srv-timeout" class="input" type="number" bind:value={draft.timeout as string} /></div>
    <div class="field"><label for="srv-retention">Retention in days</label><input id="srv-retention" class="input" type="number" bind:value={draft.retention as string} /></div>
    <div class="field"><label for="srv-priority">Priority</label><input id="srv-priority" class="input" type="number" bind:value={draft.priority as string} /><small class="dim">0 is the highest priority.</small></div>
    <div class="field"><label for="srv-pipelining">Article requests per connection</label><input id="srv-pipelining" class="input" type="number" bind:value={draft.pipelining_requests as string} /></div>
    <div class="field"><label for="srv-quota">Quota</label><input id="srv-quota" class="input" bind:value={draft.quota as string} placeholder="For example 100G" /></div>
    <div class="field"><label for="srv-ciphers">Cipher string</label><input id="srv-ciphers" class="input" bind:value={draft.ssl_ciphers as string} autocapitalize="none" spellcheck="false" /></div>
    <div class="field"><label for="srv-expire">Account expiration date</label><input id="srv-expire" class="input" type="date" bind:value={draft.expire_date as string} /><small class="dim">SABnzbd warns 5 days before the account expires.</small></div>
    <div class="field"><label for="srv-notes">Notes</label><input id="srv-notes" class="input" bind:value={draft.notes as string} /></div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.enable as boolean} /> Enable</label></div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.required as boolean} /> Required</label><small class="dim">Downloading pauses when this server cannot be reached.</small></div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.optional as boolean} /> Optional</label><small class="dim">Temporary disabled for 10 minutes when the connection fails.</small></div>
    {#if tested}<Notice kind={tested.ok ? 'ok' : 'error'}>{tested.message}</Notice>{/if}
    {#if message}<Notice>{message}</Notice>{/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={test}>Test Server</button>
      <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>Cancel</button>
      <button class="btn primary" disabled={busy || !String(draft.displayname).trim() || !String(draft.host).trim()}>Save</button>
    </div>
  </form>
</Dialog>

<ConfirmDialog bind:open={removeOpen} title="Delete {removing?.displayname || removing?.name}?" label="Delete" danger onconfirm={remove}>
  <p>The server is removed from SABnzbd. Downloads that use only this server cannot finish.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={clearOpen} title="Reset the counters of {clearing?.displayname || clearing?.name}?" label="Reset counters" danger onconfirm={clearCounters}>
  <p>SABnzbd sets the downloaded amounts of this server back to zero. If SABnzbd has its own login, this works only in SABnzbd itself.</p>
</ConfirmDialog>

<style>
  .error {
    color: var(--err);
  }

  .chart {
    margin: 0 0 var(--s4);
  }

  .chart svg {
    display: block;
    width: 100%;
    height: 80px;
  }

  .chart .base {
    stroke: var(--line3);
    vector-effect: non-scaling-stroke;
  }

  .chart .hit {
    fill: transparent;
  }

  .chart .day {
    fill: var(--acc);
  }

  .chart g:hover .hit {
    fill: var(--hover);
  }
</style>
