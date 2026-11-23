<script lang="ts">
  import { closeDecision } from '../lib/dialog.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { createGroup, cutoffChoices, groupError, itemId, itemName, moveItem, renameGroup, setAllowed, setScore, takeOut, ungroup, withValidCutoff, type Profile } from '../lib/qualityprofile.ts';
  import type { Failure } from '../lib/schema.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance }: { instance: Instance } = $props();
  let base = $derived(`/api/i/${instance.id}/api/v3/qualityprofile`);

  let items = $state<Profile[] | null>(null);
  let error = $state('');
  let open = $state(false);
  let editing = $state<Profile | null>(null);
  let start = '';
  let failures = $state<Failure[]>([]);
  let message = $state('');
  let busy = $state(false);
  let discardOpen = $state(false);
  let removing = $state<Profile | null>(null);
  let removeOpen = $state(false);
  let grouping = $state(false);
  let picked = $state<number[]>([]);
  let groupName = $state('');
  let groupMsg = $state('');

  async function load() {
    try {
      items = await request<Profile[]>('GET', base);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  function edit(p: Profile) {
    editing = $state.snapshot(p) as Profile;
    start = JSON.stringify(editing);
    failures = [];
    message = '';
    stopGrouping();
    open = true;
  }

  async function add() {
    try {
      const schema = await request<Profile>('GET', `${base}/schema`);
      edit({ ...schema, name: '' });
    } catch (e) {
      error = messageOf(e);
    }
  }

  async function save() {
    if (!editing) return;
    busy = true;
    try {
      const p = withValidCutoff($state.snapshot(editing) as Profile);
      if (p.id) await request('PUT', `${base}/${p.id}`, p);
      else await request('POST', base, p);
      open = false;
      toast(`${p.name} saved`);
      await load();
    } catch (e) {
      failures = e instanceof ApiError ? (e.failures as Failure[]) : [];
      message = failures.length ? '' : messageOf(e);
    } finally {
      busy = false;
    }
  }

  function stopGrouping() {
    grouping = false;
    picked = [];
    groupName = '';
    groupMsg = '';
  }

  function change(next: (p: Profile) => Profile) {
    if (editing) editing = next($state.snapshot(editing) as Profile);
  }

  function makeGroup() {
    groupMsg = groupError(picked.length, groupName);
    if (groupMsg) return;
    change((p) => createGroup(p, picked, groupName));
    stopGrouping();
  }

  function pick(id: number, on: boolean) {
    picked = on ? [...picked, id] : picked.filter((p) => p !== id);
  }

  function cancel() {
    const d = closeDecision(busy, JSON.stringify($state.snapshot(editing)) !== start);
    if (d === 'ask') discardOpen = true;
    else if (d === 'close') open = false;
  }

  async function remove() {
    if (!removing?.id) return;
    await request('DELETE', `${base}/${removing.id}`);
    toast(`${removing.name} deleted`);
    await load();
  }

  function cutoffName(p: Profile): string {
    return cutoffChoices(p.items.map((i) => ({ ...i, allowed: true }))).find((c) => c.id === p.cutoff)?.name ?? '–';
  }

  let order = $derived(editing ? editing.items.map((_, i) => i).reverse() : []);
  let choices = $derived(editing ? cutoffChoices(editing.items) : []);
</script>

<div class="bar">
  <h2>Profiles</h2>
  <button class="btn primary" onclick={add}>Add</button>
</div>

{#if error}
  <Notice>Profiles could not be loaded: {error}</Notice>
{:else if !items}
  <Skeleton rows={3} label="Loading profiles…" />
{:else}
  <table class="list">
    <thead><tr><th>Name</th><th>Cutoff</th><th>Upgrades</th><th class="end"><span class="sr">Actions</span></th></tr></thead>
    <tbody>
      {#each items as p (p.id)}
        <tr>
          <td data-label="Name">{p.name}</td>
          <td data-label="Cutoff">{cutoffName(p)}</td>
          <td data-label="Upgrades">{p.upgradeAllowed ? 'Yes' : 'No'}</td>
          <td class="end">
            <button class="btn small" onclick={() => edit(p)}>Edit</button>
            <button class="btn small danger" onclick={() => ((removing = p), (removeOpen = true))}>Delete</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<Dialog bind:open title={editing?.id ? `Edit ${editing.name}` : 'Add profile'} {busy} onrequestclose={cancel}>
  {#if editing}
    <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
      <label class="field"><span>Name</span><input class="input" bind:value={editing.name} /></label>
      <label class="check"><input type="checkbox" bind:checked={editing.upgradeAllowed} /> Upgrades allowed</label>
      <label class="field">
        <span>Upgrade until</span>
        <select class="input" bind:value={editing.cutoff}>
          {#each choices as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
        </select>
      </label>
      <fieldset>
        <legend>Qualities, best first</legend>
        {#each order as i (itemId(editing.items[i]))}
          {@const item = editing.items[i]}
          <div class="row">
            <label class="check">
              <input type="checkbox" checked={item.allowed} onchange={(e) => editing && (editing.items = setAllowed(editing.items, i, e.currentTarget.checked))} />
              {#if item.items.length}
                <input class="input name" aria-label="Group name" value={itemName(item)} oninput={(e) => change((p) => renameGroup(p, itemId(item), e.currentTarget.value))} />
              {:else}
                {itemName(item)}
              {/if}
            </label>
            <span class="moves">
              {#if grouping && !item.items.length}
                <label class="check pick"><input type="checkbox" checked={picked.includes(itemId(item))} onchange={(e) => pick(itemId(item), e.currentTarget.checked)} /> Group</label>
              {:else}
                {#if item.items.length}
                  <button type="button" class="btn small ghost" onclick={() => change((p) => ungroup(p, itemId(item)))}>Ungroup</button>
                {/if}
                <button type="button" class="btn small ghost" aria-label="Move {itemName(item)} up" disabled={i === editing.items.length - 1} onclick={() => editing && (editing.items = moveItem(editing.items, i, 'up'))}>Up</button>
                <button type="button" class="btn small ghost" aria-label="Move {itemName(item)} down" disabled={i === 0} onclick={() => editing && (editing.items = moveItem(editing.items, i, 'down'))}>Down</button>
              {/if}
            </span>
            {#if item.items.length}
              <small class="dim members">
                {#each item.items as m (itemId(m))}
                  <span>{itemName(m)} <button type="button" class="btn small ghost" aria-label="Take {itemName(m)} out of {itemName(item)}" onclick={() => change((p) => takeOut(p, itemId(item), itemId(m)))}>Take out</button></span>
                {/each}
              </small>
            {/if}
          </div>
        {/each}
        {#if grouping}
          <div class="newgroup">
            <input class="input" aria-label="Name of the new group" placeholder="Group name" bind:value={groupName} />
            <button type="button" class="btn small primary" onclick={makeGroup}>Create group</button>
            <button type="button" class="btn small" onclick={stopGrouping}>Cancel</button>
          </div>
          {#if groupMsg}<Notice>{groupMsg}</Notice>{/if}
        {:else}
          <button type="button" class="btn small" onclick={() => (grouping = true)}>Group qualities…</button>
        {/if}
      </fieldset>
      {#if editing.formatItems?.length}
        <fieldset>
          <legend>Custom format scores</legend>
          {#each editing.formatItems as f (f.format)}
            <label class="field score"><span>{f.name}</span><input class="input" type="number" value={f.score} oninput={(e) => editing && (editing = setScore(editing, f.format, Number(e.currentTarget.value)))} /></label>
          {/each}
        </fieldset>
        <label class="field"><span>Minimum custom format score</span><input class="input" type="number" bind:value={editing.minFormatScore} /></label>
        <label class="field"><span>Upgrade until custom format score</span><input class="input" type="number" bind:value={editing.cutoffFormatScore} /></label>
        {#if editing.minUpgradeFormatScore !== undefined}
          <label class="field"><span>Minimum custom format score increment</span><input class="input" type="number" bind:value={editing.minUpgradeFormatScore} /></label>
        {/if}
      {/if}
      {#each failures as f, i (i)}<Notice kind="error">{f.propertyName ? `${f.propertyName}: ` : ''}{f.errorMessage}</Notice>{/each}
      {#if message}<Notice>{message}</Notice>{/if}
      <div class="actions">
        <button type="button" class="btn" disabled={busy} onclick={cancel}>Cancel</button>
        <button class="btn primary" disabled={busy}>Save</button>
      </div>
    </form>
  {/if}
</Dialog>

<ConfirmDialog bind:open={discardOpen} title="Discard changes?" label="Discard" danger onconfirm={async () => void (open = false)}>
  <p>The changes to {editing?.name || 'the profile'} are not saved.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={removeOpen} title="Delete {removing?.name}?" label="Delete" danger onconfirm={remove}>
  <p>The profile is removed from {instance.name || instance.id}. A profile that is still in use cannot be deleted.</p>
</ConfirmDialog>

<style>
  fieldset {
    margin: 0 0 var(--s3);
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }

  legend {
    padding: 0 var(--s1);
    color: var(--dim);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 var(--s2);
  }

  .row small {
    flex-basis: 100%;
    margin: calc(-1 * var(--s1)) 0 var(--s1) var(--s6);
  }

  .moves {
    display: flex;
    align-items: center;
  }

  .name {
    width: 14em;
    max-width: 100%;
  }

  .members {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--s3);
  }

  .newgroup {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin: var(--s2) 0;
  }

  .score {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  .score .input {
    width: 90px;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
