<script lang="ts">
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import CreateLogin from '../components/CreateLogin.svelte';
  import Dialog from '../components/Dialog.svelte';
  import InstanceDialog from '../components/InstanceDialog.svelte';
  import Icon from '../components/Icon.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Notice from '../components/Notice.svelte';
  import TokenDialog from '../components/TokenDialog.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { applyGlass, GLASS_LEVELS, glassOf, saveGlass, supportsRefraction, type Glass } from '../lib/glass.ts';
  import { hrefFor } from '../lib/router.ts';
  import type { AuthStatus } from '../lib/auth.ts';
  import { groupByType, typeLabels, type Instance } from '../lib/instances.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { when, type ApiToken } from '../lib/tokens.ts';

  let { status, instances, error, onchange, onstatus }: { status: AuthStatus; instances: Instance[] | null; error: string; onchange: () => Promise<void>; onstatus: () => Promise<void> } = $props();
  function pickGlass(level: Glass) {
    glass = level;
    saveGlass(localStorage, level);
    applyGlass(document.documentElement, level, supportsRefraction(navigator));
  }

  let sorted = $derived(groupByType(instances ?? []).flatMap((g) => g.instances));
  let glass = $state<Glass>(glassOf(localStorage));
  let formOpen = $state(false);
  let editing = $state<Instance | null>(null);
  let deleting = $state<Instance | null>(null);
  let deleteOpen = $state(false);
  let modeOpen = $state(false);
  let createOpen = $state(false);
  let local = $derived(status.mode === 'local');
  let tokens = $state<ApiToken[] | null>(null);
  let tokensError = $state('');
  let tokenOpen = $state(false);
  let revoking = $state<ApiToken | null>(null);
  let revokeOpen = $state(false);

  function edit(i: Instance | null) {
    editing = i;
    formOpen = true;
  }

  let shownBusy = $state(false);

  async function setShown(i: Instance, key: 'hideCalendar' | 'hideDashboard', shown: boolean) {
    shownBusy = true;
    try {
      await request('PUT', `/api/instances/${i.id}`, { ...i, apiKey: '', [key]: !shown });
      await onchange();
    } catch (e) {
      toast(messageOf(e));
      await onchange();
    } finally {
      shownBusy = false;
    }
  }

  function askDelete(i: Instance) {
    deleting = i;
    deleteOpen = true;
  }

  async function remove() {
    await request('DELETE', `/api/instances/${deleting?.id}`);
    await onchange();
    toast(`Instance ${deleting?.id} deleted`);
  }

  async function loadTokens() {
    try {
      tokens = await request<ApiToken[]>('GET', '/api/tokens');
      tokensError = '';
    } catch (e) {
      tokensError = messageOf(e);
    }
  }

  loadTokens();

  function askRevoke(t: ApiToken) {
    revoking = t;
    revokeOpen = true;
  }

  async function revoke() {
    await request('DELETE', `/api/tokens/${revoking?.id}`);
    await loadTokens();
    toast(`Token ${revoking?.name} revoked`);
  }

  async function switchMode() {
    const enable = !local;
    await request('PUT', '/api/auth/mode', { mode: enable ? 'local' : 'none' });
    await onstatus();
    toast(enable ? 'Login enabled' : 'Login disabled');
  }

  async function created() {
    createOpen = false;
    await onstatus();
    toast('Login enabled');
  }

  async function saved() {
    await onchange();
    toast('Instance saved');
  }
</script>

<section>
  <div class="bar">
    <h2>Instances</h2>
    <button class="btn primary" onclick={() => edit(null)}><Icon name="plus" size={16} />Add instance</button>
  </div>
  {#if error}
    <Notice>Instances could not be loaded: {error}</Notice>
  {:else if !instances}
    <Skeleton rows={3} />
  {:else if sorted.length === 0}
    <p class="dim">No instances yet. Add Sonarr, Radarr, SABnzbd, Prowlarr or Seerr with “Add instance”.</p>
  {:else}
    <table class="list">
      <thead><tr><th>Name</th><th>ID</th><th>Type</th><th>URL</th><th>Source</th><th>Calendar</th><th>Dashboard</th><th></th></tr></thead>
      <tbody>
        {#each sorted as i (i.id)}
          <tr>
            <td data-label="Name">{i.name}</td>
            <td data-label="ID" class="dim">{i.id}</td>
            <td data-label="Type">{typeLabels[i.type]}</td>
            <td data-label="URL">{i.url}</td>
            <td data-label="Source">{#if i.locked}<span class="badge" title="Set by environment variables, change it there">env</span>{:else}<span class="badge">arrhub.json</span>{/if}</td>
            <td data-label="Calendar">
              {#if i.type === 'sonarr' || i.type === 'radarr'}
                <label class="check" title={i.locked ? `Set by ARRHUB_${i.id.toUpperCase()}_CALENDAR in the environment` : ''}><input type="checkbox" checked={!i.hideCalendar} disabled={i.locked || shownBusy} aria-label="Show {i.name} in the calendar" onchange={(e) => setShown(i, 'hideCalendar', e.currentTarget.checked)} />Show</label>
              {:else}<span class="dim">–</span>{/if}
            </td>
            <td data-label="Dashboard">
              <label class="check" title={i.locked ? `Set by ARRHUB_${i.id.toUpperCase()}_DASHBOARD in the environment` : ''}><input type="checkbox" checked={!i.hideDashboard} disabled={i.locked || shownBusy} aria-label="Show {i.name} on the dashboard" onchange={(e) => setShown(i, 'hideDashboard', e.currentTarget.checked)} />Show</label>
            </td>
            <td class="end">
              {#if i.locked}
                <span class="dim">Change in the environment</span>
              {:else}
                <button class="btn small" onclick={() => edit(i)}><Icon name="edit" size={16} />Edit</button>
                <button class="btn small danger" onclick={() => askDelete(i)}><Icon name="trash" size={16} />Delete</button>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</section>

<section>
  <h2>Appearance</h2>
  <fieldset class="glass">
    <legend class="dim">Glass effect</legend>
    {#each GLASS_LEVELS as g (g)}
      <button class="btn" class:primary={glass === g} aria-pressed={glass === g} onclick={() => pickGlass(g)}>{ { off: 'Off', subtle: 'Subtle', medium: 'Medium', strong: 'Strong', liquid: 'Liquid glass' }[g] }</button>
    {/each}
  </fieldset>
  <p class="dim">Saved in this browser only. Liquid glass bends the background at the edges in Chrome, Edge and Brave.</p>
</section>

<section>
  <div class="bar">
    <h2>Login</h2>
    {#if status.modeLocked}
      <span class="dim">Set by ARRHUB_AUTH_MODE</span>
    {:else if local}
      <button class="btn danger" onclick={() => (modeOpen = true)}>Disable login</button>
    {:else if status.setupRequired}
      <button class="btn primary" onclick={() => (createOpen = true)}>Enable login</button>
    {:else}
      <button class="btn primary" onclick={() => (modeOpen = true)}>Enable login</button>
    {/if}
  </div>
  {#if local}
    <p class="dim">Username and password are required{status.username ? ` (user ${status.username})` : ''}.</p>
  {:else}
    <p class="warn">Login is disabled. Everyone who can reach arrhub has full access.</p>
  {/if}
</section>

<section>
  <div class="bar">
    <h2>API tokens</h2>
    <button class="btn primary" onclick={() => (tokenOpen = true)}><Icon name="plus" size={16} />Create token</button>
  </div>
  <p class="dim intro">For scripts, Home Assistant or n8n: send the header <code>Authorization: Bearer &lt;token&gt;</code>. See the <a href={hrefFor({ page: 'api' })}>API reference</a>.</p>
  {#if tokensError}
    <Notice>API tokens could not be loaded: {tokensError}</Notice>
  {:else if !tokens}
    <Skeleton rows={3} />
  {:else if tokens.length === 0}
    <p class="dim">No API tokens yet.</p>
  {:else}
    <table class="list">
      <thead><tr><th>Name</th><th>Access</th><th>Created</th><th>Last used</th><th></th></tr></thead>
      <tbody>
        {#each tokens as t (t.id)}
          <tr>
            <td data-label="Name">{t.name}</td>
            <td data-label="Access"><span class="badge">{t.scope}</span></td>
            <td data-label="Created">{when(t.created)}</td>
            <td data-label="Last used" class:dim={!t.lastUsed}>{when(t.lastUsed)}</td>
            <td class="end"><button class="btn small danger" onclick={() => askRevoke(t)}><Icon name="trash" size={16} />Revoke</button></td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</section>

<InstanceDialog bind:open={formOpen} {editing} onsaved={saved} />

<ConfirmDialog bind:open={deleteOpen} title="Delete {deleting?.name}?" label="Delete" danger onconfirm={remove}>
  <p>arrhub forgets the instance <b>{deleting?.id}</b> and its API key. Nothing changes in the app itself.</p>
</ConfirmDialog>

<TokenDialog bind:open={tokenOpen} oncreated={loadTokens} />

<ConfirmDialog bind:open={revokeOpen} title="Revoke {revoking?.name}?" label="Revoke" danger onconfirm={revoke}>
  <p>Requests with this token are rejected from now on. This cannot be undone; scripts need a new token.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={modeOpen} title={local ? 'Disable login?' : 'Enable login?'} label={local ? 'Disable login' : 'Enable login'} danger={local} onconfirm={switchMode}>
  {#if local}
    <Notice>Without login everyone who can reach arrhub controls all instances, their downloads and settings. Only do this if arrhub is protected otherwise, for example by a reverse proxy with its own login.</Notice>
  {:else}
    <p>Username and password will be required again. Forgot the password? Set <code>ARRHUB_RESET_PASSWORD</code> to a new random value and restart arrhub.</p>
  {/if}
</ConfirmDialog>

<Dialog bind:open={createOpen} title="Enable login">
  <p class="gap">Create the login. Afterwards username and password are required.</p>
  <CreateLogin ondone={created} oncancel={() => (createOpen = false)} />
</Dialog>

<style>
  section {
    max-width: 1100px;
    margin-bottom: 24px;
  }

  p {
    margin: 0;
  }

  .warn {
    color: var(--warn);
  }

  .gap {
    margin-bottom: var(--s3);
  }

  .glass {
    min-width: 0;
    padding: 0;
    border: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    margin: var(--s2) 0;
  }

  .intro {
    margin-bottom: 10px;
  }

  .end .btn + .btn {
    margin-left: 6px;
  }
</style>
