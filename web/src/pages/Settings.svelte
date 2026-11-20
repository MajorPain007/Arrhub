<script lang="ts">
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import InstanceDialog from '../components/InstanceDialog.svelte';
  import Loading from '../components/Loading.svelte';
  import Notice from '../components/Notice.svelte';
  import { request } from '../lib/api.ts';
  import type { AuthStatus } from '../lib/auth.ts';
  import { groupByType, typeLabels, type Instance } from '../lib/instances.ts';

  let { status, instances, error, onchange, onstatus }: { status: AuthStatus; instances: Instance[] | null; error: string; onchange: () => Promise<void>; onstatus: () => Promise<void> } = $props();
  let sorted = $derived(groupByType(instances ?? []).flatMap((g) => g.instances));
  let formOpen = $state(false);
  let editing = $state<Instance | null>(null);
  let deleting = $state<Instance | null>(null);
  let deleteOpen = $state(false);
  let modeOpen = $state(false);
  let local = $derived(status.mode === 'local');

  function edit(i: Instance | null) {
    editing = i;
    formOpen = true;
  }

  function askDelete(i: Instance) {
    deleting = i;
    deleteOpen = true;
  }

  async function remove() {
    await request('DELETE', `/api/instances/${deleting?.id}`);
    await onchange();
  }

  async function switchMode() {
    await request('PUT', '/api/auth/mode', { mode: local ? 'none' : 'local' });
    await onstatus();
  }
</script>

<section>
  <div class="bar">
    <h2>Instances</h2>
    <button class="btn primary" onclick={() => edit(null)}>Add instance</button>
  </div>
  {#if error}
    <Notice>Instances could not be loaded: {error}</Notice>
  {:else if !instances}
    <Loading />
  {:else if sorted.length === 0}
    <p class="dim">No instances yet. Add Sonarr, Radarr, SABnzbd, Prowlarr or Seerr with “Add instance”.</p>
  {:else}
    <table class="list">
      <thead><tr><th>Name</th><th>ID</th><th>Type</th><th>URL</th><th>Source</th><th></th></tr></thead>
      <tbody>
        {#each sorted as i (i.id)}
          <tr>
            <td data-label="Name">{i.name}</td>
            <td data-label="ID" class="dim">{i.id}</td>
            <td data-label="Type">{typeLabels[i.type]}</td>
            <td data-label="URL">{i.url}</td>
            <td data-label="Source">{#if i.locked}<span class="badge" title="Set by environment variables, change it there">env</span>{:else}<span class="badge">arrhub.json</span>{/if}</td>
            <td class="end">
              {#if i.locked}
                <span class="dim">Change in the environment</span>
              {:else}
                <button class="btn small" onclick={() => edit(i)}>Edit</button>
                <button class="btn small danger" onclick={() => askDelete(i)}>Delete</button>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</section>

<section>
  <div class="bar">
    <h2>Login</h2>
    {#if local}
      <button class="btn danger" onclick={() => (modeOpen = true)}>Disable login</button>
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

<InstanceDialog bind:open={formOpen} {editing} onsaved={onchange} />

<ConfirmDialog bind:open={deleteOpen} title="Delete {deleting?.name}?" label="Delete" danger onconfirm={remove}>
  <p>arrhub forgets the instance <b>{deleting?.id}</b> and its API key. Nothing changes in the app itself.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={modeOpen} title={local ? 'Disable login?' : 'Enable login?'} label={local ? 'Disable login' : 'Enable login'} danger={local} onconfirm={switchMode}>
  {#if local}
    <Notice>Without login everyone who can reach arrhub controls all instances, their downloads and settings. Only do this if arrhub is protected otherwise, for example by a reverse proxy with its own login.</Notice>
  {:else if status.setupRequired}
    <p>You will create a username and password next.</p>
  {:else}
    <p>Username and password will be required again. Forgot the password? Start arrhub once with <code>ARRHUB_RESET_PASSWORD=1</code>.</p>
  {/if}
</ConfirmDialog>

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

  .end .btn + .btn {
    margin-left: 6px;
  }
</style>
