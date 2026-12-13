<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { size } from '../lib/activity.ts';
  import { clearServerCounters, deleteCall, listOf, retypeHint, statsCall, sabRun, sectionCall, serverCall, serverDraftOf, serverTestCall, serverVerify, testResult, type ServerDraft } from '../lib/sab.ts';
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
  let stats = $state<Record<string, { day: number; total: number }>>({});
  let clearing = $state<Server | null>(null);
  let clearOpen = $state(false);

  async function load() {
    try {
      servers = listOf(await sabRun(sectionCall(instance, 'servers')), 'servers');
      error = '';
      stats = (await request<{ servers?: Record<string, { day: number; total: number }> }>('GET', statsCall(instance).path)).servers ?? {};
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
          <td data-label="Downloaded">{size(stats[String(s.name)]?.day ?? 0)} today, {size(stats[String(s.name)]?.total ?? 0)} total</td>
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
</style>
