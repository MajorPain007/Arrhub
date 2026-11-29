<script lang="ts">
  import { tick } from 'svelte';
  import { closeDecision } from '../lib/dialog.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { createGroup, cutoffChoices, groupError, itemId, itemKey, itemName, moveTo, renameGroup, setAllowed, setScore, takeOut, ungroup, withValidCutoff, type Language, type Profile, type QItem } from '../lib/qualityprofile.ts';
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
  let languages = $state<Language[]>([]);
  let filter = $state('');
  let dragFrom = $state<number | null>(null);
  let dragTo = $state<number | null>(null);
  let moved = $state('');
  let list = $state<HTMLElement>();

  async function load() {
    try {
      items = await request<Profile[]>('GET', base);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  async function loadLanguages() {
    if (languages.length) return;
    try {
      languages = await request<Language[]>('GET', `/api/i/${instance.id}/api/v3/language`);
    } catch (e) {
      message = `Languages could not be loaded: ${messageOf(e)}`;
    }
  }

  function edit(p: Profile) {
    editing = $state.snapshot(p) as Profile;
    start = JSON.stringify(editing);
    failures = [];
    message = '';
    filter = '';
    stopGrouping();
    if (editing.language) loadLanguages();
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
    picked = [];
    groupName = '';
  }

  function pick(id: number, on: boolean) {
    picked = on ? [...picked.filter((p) => p !== id), id] : picked.filter((p) => p !== id);
  }

  function cancel() {
    const d = closeDecision(busy, JSON.stringify($state.snapshot(editing)) !== start);
    if (d === 'ask') discardOpen = true;
    else if (d === 'close') open = false;
  }

  function askRemove(p: Profile) {
    removing = p;
    removeOpen = true;
  }

  async function remove() {
    if (!removing?.id) return;
    await request('DELETE', `${base}/${removing.id}`);
    if (editing?.id === removing.id) open = false;
    toast(`${removing.name} deleted`);
    await load();
  }

  function cutoffName(p: Profile): string {
    return cutoffChoices(p.items.map((i) => ({ ...i, allowed: true }))).find((c) => c.id === p.cutoff)?.name ?? '–';
  }

  async function move(from: number, to: number) {
    if (!editing || to < 0 || to >= editing.items.length || from === to) return;
    const item = editing.items[from];
    editing.items = moveTo(editing.items, from, to);
    moved = `${itemName(item)} is now at place ${editing.items.length - to} of ${editing.items.length}.`;
    await tick();
    list?.querySelector<HTMLElement>(`[data-key="${itemKey(item)}"] .grip`)?.focus();
  }

  function keyMove(e: KeyboardEvent, i: number) {
    const to = { ArrowUp: i + 1, ArrowDown: i - 1, Home: (editing?.items.length ?? 0) - 1, End: 0 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    move(i, to);
  }

  function rowAt(y: number): number | null {
    const rows = [...(list?.querySelectorAll<HTMLElement>('[data-index]') ?? [])];
    const hit = rows.find((r) => y < r.getBoundingClientRect().bottom) ?? rows.at(-1);
    return hit ? Number(hit.dataset.index) : null;
  }

  function grab(e: PointerEvent, i: number) {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragFrom = i;
    dragTo = i;
  }

  function drag(e: PointerEvent) {
    if (dragFrom === null) return;
    dragTo = rowAt(e.clientY);
    const body = list?.closest<HTMLElement>('.body');
    const box = body?.getBoundingClientRect();
    if (body && box) body.scrollTop += e.clientY < box.top + 48 ? -12 : e.clientY > box.bottom - 48 ? 12 : 0;
  }

  function stopDrag() {
    dragFrom = null;
    dragTo = null;
  }

  function drop() {
    if (dragFrom !== null && dragTo !== null) move(dragFrom, dragTo);
    stopDrag();
  }

  const groupOf = (item: QItem): boolean => item.items.length > 0;

  let order = $derived(editing ? editing.items.map((_, i) => i).reverse() : []);
  let formats = $derived((editing?.formatItems ?? []).filter((f) => f.name.toLowerCase().includes(filter.trim().toLowerCase())));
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
            <button class="btn small danger" onclick={() => askRemove(p)}>Delete</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<Dialog bind:open wide title={editing?.id ? `Edit ${editing.name}` : 'Add profile'} {busy} onrequestclose={cancel}>
  {#if editing}
    <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
      <section class="general card">
        <label class="field"><span>Name</span><input class="input" bind:value={editing.name} /></label>
        <label class="check"><input type="checkbox" bind:checked={editing.upgradeAllowed} /> Upgrades allowed</label>
        {#if editing.upgradeAllowed}
          <label class="field">
            <span>Upgrade until</span>
            <select class="input" bind:value={editing.cutoff}>
              {#each editing.items.filter((i) => i.allowed) as c (itemKey(c))}<option value={itemId(c)}>{itemName(c)}</option>{/each}
            </select>
          </label>
        {/if}
        {#if editing.language}
          <label class="field">
            <span>Language</span>
            <select class="input" value={editing.language.id} onchange={(e) => editing && (editing.language = languages.find((l) => l.id === Number(e.currentTarget.value)) ?? editing.language)}>
              {#each languages.length ? languages : [editing.language] as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
            </select>
          </label>
        {/if}
        <label class="field"><span>Minimum custom format score</span><input class="input" type="number" bind:value={editing.minFormatScore} /></label>
        {#if editing.upgradeAllowed}
          <label class="field"><span>Upgrade until custom format score</span><input class="input" type="number" bind:value={editing.cutoffFormatScore} /></label>
          {#if editing.minUpgradeFormatScore !== undefined}
            <label class="field"><span>Minimum custom format score increment</span><input class="input" type="number" min="1" bind:value={editing.minUpgradeFormatScore} /></label>
          {/if}
        {/if}
      </section>

      <div class="columns">
        <section aria-labelledby="qp-qualities">
          <div class="head">
            <h3 id="qp-qualities">Qualities</h3>
            <button type="button" class="btn small" aria-pressed={grouping} onclick={() => (grouping ? stopGrouping() : (grouping = true))}>{grouping ? 'Done' : 'Edit groups'}</button>
          </div>
          <p class="dim hint">Higher is better. Qualities in a group are equal. Drag the handle or use the arrow keys on it to reorder.</p>
          {#if grouping}
            <div class="newgroup">
              <input class="input" aria-label="Name of the new group" placeholder="Group name" bind:value={groupName} onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), makeGroup())} />
              <button type="button" class="btn small primary" onclick={makeGroup}>Group {picked.length || ''} selected</button>
            </div>
            {#if groupMsg}<Notice>{groupMsg}</Notice>{/if}
          {/if}
          <ul class="qualities card" bind:this={list} onpointermove={drag} onpointerup={drop} onpointercancel={stopDrag}>
            {#each order as i (itemKey(editing.items[i]))}
              {@const item = editing.items[i]}
              <li class="row" class:group={groupOf(item)} class:lifted={dragFrom === i} class:target={dragTo === i && dragFrom !== i} data-index={i} data-key={itemKey(item)}>
                <button type="button" class="grip" aria-label="Move {itemName(item)}, place {editing.items.length - i} of {editing.items.length}" onpointerdown={(e) => grab(e, i)} onkeydown={(e) => keyMove(e, i)}><Icon name="grip" /></button>
                <label class="hit"><input type="checkbox" aria-label="Allow {itemName(item)}" checked={item.allowed} onchange={(e) => editing && (editing.items = setAllowed(editing.items, i, e.currentTarget.checked))} /></label>
                {#if groupOf(item) && grouping}
                  <input class="input name" aria-label="Name of group {itemName(item)}" value={itemName(item)} oninput={(e) => change((p) => renameGroup(p, itemId(item), e.currentTarget.value))} />
                  <button type="button" class="btn small ghost" onclick={() => change((p) => ungroup(p, itemId(item)))}>Ungroup</button>
                {:else}
                  <span class="label">{itemName(item)}</span>
                  {#if grouping}
                    <label class="hit pick"><input type="checkbox" aria-label="Select {itemName(item)} for a new group" checked={picked.includes(itemId(item))} onchange={(e) => pick(itemId(item), e.currentTarget.checked)} /></label>
                  {/if}
                {/if}
                {#if groupOf(item)}
                  <span class="members">
                    {#each item.items as m (itemKey(m))}
                      <span class="chip">
                        {itemName(m)}
                        {#if grouping}<button type="button" class="out" aria-label="Take {itemName(m)} out of {itemName(item)}" onclick={() => change((p) => takeOut(p, itemId(item), itemId(m)))}><Icon name="close" size={14} /></button>{/if}
                      </span>
                    {/each}
                  </span>
                {/if}
              </li>
            {/each}
          </ul>
          <p class="sr" aria-live="polite">{moved}</p>
        </section>

        <section aria-labelledby="qp-formats">
          <div class="head">
            <h3 id="qp-formats">Custom formats</h3>
          </div>
          {#if editing.formatItems?.length}
            <input class="input" type="search" aria-label="Filter custom formats" placeholder="Filter" bind:value={filter} />
            <div class="scores card">
              {#each formats as f (f.format)}
                <label class="score"><span>{f.name}</span><input class="input" type="number" value={f.score} oninput={(e) => editing && !Number.isNaN(e.currentTarget.valueAsNumber) && (editing = setScore(editing, f.format, e.currentTarget.valueAsNumber))} /></label>
              {:else}
                <p class="dim">No custom format matches.</p>
              {/each}
            </div>
          {:else}
            <p class="dim">No custom formats yet. Scores appear here once the app has custom formats.</p>
          {/if}
        </section>
      </div>

      {#each failures as f, i (i)}<Notice kind="error">{f.propertyName ? `${f.propertyName}: ` : ''}{f.errorMessage}</Notice>{/each}
      {#if message}<Notice>{message}</Notice>{/if}
      <div class="actions">
        {#if editing.id}<button type="button" class="btn danger left" disabled={busy} onclick={() => editing && askRemove(editing)}>Delete</button>{/if}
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
  section {
    min-width: 0;
  }

  .general {
    padding: var(--s2) var(--s4);
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 0 var(--s4);
    align-items: end;
  }

  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--s5);
    margin-top: var(--s4);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    margin-bottom: var(--s1);
  }

  .hint {
    margin: 0 0 var(--s2);
    font-size: var(--fs-s);
  }

  .card {
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: color-mix(in srgb, var(--txt) 5%, transparent);
    box-shadow: var(--lg-edge);
    background-image: var(--lg-shine);
  }

  .qualities {
    margin: 0;
    padding: 0;
    overflow: hidden;
    list-style: none;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s1) 0;
    min-height: var(--tap);
    padding: 2px var(--s3) 2px 0;
    border-top: 1px solid var(--line2);
  }

  .row:first-child {
    border-top: 0;
  }

  .row input[type='checkbox'] {
    width: 18px;
    height: 18px;
    accent-color: var(--acc);
  }

  .row.lifted {
    opacity: 0.5;
  }

  .row.target {
    background: var(--hover);
    box-shadow: inset 0 2px 0 var(--acc);
  }

  .label {
    flex: 1;
    margin-left: var(--s1);
    min-width: 0;
  }

  .group .label {
    font-weight: 600;
  }

  .hit {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    cursor: pointer;
  }

  .grip {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    padding: 0;
    border: 0;
    border-radius: var(--radius);
    background: none;
    color: var(--dim);
    cursor: grab;
    touch-action: none;
  }

  .grip:hover,
  .grip:focus-visible {
    background: var(--hover);
    color: var(--txt);
  }

  .grip:focus-visible {
    outline: 2px solid var(--acc);
  }

  .name {
    flex: 1;
    min-width: 8em;
  }

  .pick {
    margin-left: auto;
  }

  .members {
    display: flex;
    flex-basis: 100%;
    flex-wrap: wrap;
    gap: var(--s1);
    padding: 0 0 var(--s1) calc(2 * var(--tap) + var(--s2));
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    padding: 2px var(--s2);
    border-radius: 999px;
    background: var(--panel2);
    color: var(--dim);
    font-size: var(--fs-s);
  }

  .out {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    margin: -2px calc(-1 * var(--s2)) -2px 0;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--dim);
    cursor: pointer;
  }

  .out:hover,
  .out:focus-visible {
    background: var(--hover);
    color: var(--err);
  }

  .newgroup {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin: 0 0 var(--s2);
  }

  .newgroup .input {
    flex: 1;
    min-width: 10em;
  }

  .scores {
    margin-top: var(--s2);
    padding: 0 var(--s3);
  }

  .score:last-child {
    border-bottom: 0;
  }

  .score {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    min-height: var(--tap);
    border-bottom: 1px solid var(--line2);
  }

  .score span {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .score .input {
    flex: none;
    width: 96px;
  }

  .left {
    margin-right: auto;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  @media (max-width: 768px) {
    .columns {
      grid-template-columns: 1fr;
    }

    .chip {
      padding: var(--s1) var(--s3);
      font-size: var(--fs-m);
    }

    .out {
      width: var(--tap);
      height: var(--tap);
      margin: calc(-1 * var(--s3)) calc(-1 * var(--s3)) calc(-1 * var(--s3)) 0;
    }

    .members {
      padding-left: var(--s2);
    }
  }
</style>
