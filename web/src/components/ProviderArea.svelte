<script lang="ts">
  import { safeLink } from '../lib/url.ts';
  import { closeDecision } from '../lib/dialog.ts';
  import AdvancedToggle from './AdvancedToggle.svelte';
  import ConfigArea from './ConfigArea.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import SchemaForm from './SchemaForm.svelte';
  import Skeleton from './Skeleton.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { draftExtras, extraFields, missingExtras, withExtras } from '../lib/importlist.ts';
  import type { Instance } from '../lib/instances.ts';
  import { areaBase, bulkDeleteCall, bulkEditCall, capabilitiesOf, deleteCall, hasTags, isDisabled, manageFlagsOf, priorityOf, saveCall, switches, testAllCall, testAllResults, tagModes, testCall, toolAreas, type Area, type Provider, type TagMode, type TestResult } from '../lib/providers.ts';
  import { draftOf, fieldsFrom, optionsOf, otherFailures, type Draft, type Failure } from '../lib/schema.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance, area, label, dirty = $bindable(false) }: { instance: Instance; area: Area; label: string; dirty?: boolean } = $props();
  let tools = $derived(toolAreas.includes(area));
  let base = $derived(areaBase(instance.id, area));

  let items = $state<Provider[] | null>(null);
  let error = $state('');
  let schemas = $state<Provider[] | null>(null);
  let pickOpen = $state(false);
  let pickError = $state('');

  let editOpen = $state(false);
  let editing = $state<Provider | null>(null);
  let start = '';
  let draft = $state<Draft>({});
  let failures = $state<Failure[]>([]);
  let message = $state('');
  let passed = $state(false);
  let busy = $state(false);
  let discardOpen = $state(false);
  let forceOpen = $state(false);
  let extras = $state<Record<string, unknown>>({});
  let tags = $state<{ id: number; label: string }[]>([]);
  let roots = $state<{ path: string }[]>([]);
  let profiles = $state<{ id: number; name: string }[]>([]);
  let removing = $state<Provider | null>(null);
  let removeOpen = $state(false);

  let results = $state<Record<number, TestResult>>({});
  let testing = $state(false);
  let testNote = $state('');
  let testFailed = $state(false);
  let manageOpen = $state(false);
  let picked = $state<number[]>([]);
  let flags = $state<Record<string, string>>({});
  let priority = $state<string | number | null>('');
  let tagMode = $state<'' | TagMode>('');
  let tagIds = $state<number[]>([]);
  let manageTags = $state<{ id: number; label: string }[]>([]);
  let manageError = $state('');
  let manageBusy = $state(false);
  let deleteManyOpen = $state(false);
  let manageFields = $derived(manageFlagsOf(area, instance.type));
  let hasPriority = $derived(area !== 'importlist');
  let priorityGiven = $derived(priority !== null && priority !== '');
  let canApply = $derived(picked.length > 0 && (!priorityGiven || priorityOf(priority) !== null) && (Object.values(flags).some((v) => v) || priorityGiven || tagMode !== ''));

  async function testAll() {
    testing = true;
    testNote = '';
    testFailed = false;
    try {
      const c = testAllCall(base);
      const list = testAllResults(await request(c.method, c.path));
      results = Object.fromEntries(list.map((r) => [r.id, r]));
      const bad = list.filter((r) => !r.ok).length;
      testNote = list.length === 0 ? 'Nothing to test.' : bad === 0 ? `All ${list.length} passed.` : `${bad} of ${list.length} failed.`;
      testFailed = bad > 0;
    } catch (e) {
      testNote = `The test could not run: ${messageOf(e)}`;
      testFailed = true;
    } finally {
      testing = false;
    }
  }

  async function openManage() {
    picked = [];
    flags = {};
    priority = '';
    tagMode = '';
    tagIds = [];
    manageError = '';
    manageOpen = true;
    try {
      manageTags = await request<{ id: number; label: string }[]>('GET', `/api/i/${instance.id}/api/v3/tag`);
    } catch (e) {
      manageError = `The tags could not be loaded: ${messageOf(e)}`;
    }
  }

  function togglePicked(id: number, on: boolean) {
    picked = on ? [...picked, id] : picked.filter((x) => x !== id);
  }

  async function applyMany() {
    manageBusy = true;
    manageError = '';
    try {
      const change: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(flags)) if (v) change[k] = v === 'yes';
      if (priorityGiven) change.priority = priorityOf(priority);
      const c = bulkEditCall(base, $state.snapshot(picked), change, tagMode ? { ids: $state.snapshot(tagIds), mode: tagMode } : undefined);
      await request(c.method, c.path, c.body);
      toast(`${picked.length} ${label} changed`);
      manageOpen = false;
      await load();
    } catch (e) {
      manageError = messageOf(e);
    } finally {
      manageBusy = false;
    }
  }

  async function deleteMany() {
    const c = bulkDeleteCall(base, $state.snapshot(picked));
    await request(c.method, c.path, c.body);
    toast(`${picked.length} ${label} deleted`);
    manageOpen = false;
    await load();
  }

  async function load() {
    try {
      items = await request<Provider[]>('GET', base);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  async function openPicker() {
    pickOpen = true;
    if (schemas) return;
    try {
      schemas = (await request<Provider[]>('GET', `${base}/schema`)).sort((a, b) => a.implementationName.localeCompare(b.implementationName));
      pickError = '';
    } catch (e) {
      pickError = messageOf(e);
    }
  }

  let listed = $derived(area === 'importlist' ? extraFields(instance.type) : []);

  async function loadChoices(fresh: boolean) {
    try {
      if (hasTags(editing!)) tags = await request<{ id: number; label: string }[]>('GET', `/api/i/${instance.id}/api/v3/tag`);
      if (listed.length) {
        roots = await request<{ path: string }[]>('GET', `/api/i/${instance.id}/api/v3/rootfolder`);
        profiles = await request<{ id: number; name: string }[]>('GET', `/api/i/${instance.id}/api/v3/qualityprofile`);
        if (fresh) {
          extras.rootFolderPath ||= roots[0]?.path ?? '';
          extras.qualityProfileId ||= profiles[0]?.id ?? 0;
          start = JSON.stringify(current());
        }
      }
    } catch (e) {
      message = `The choices for tags, root folder and profile could not be loaded: ${messageOf(e)}`;
    }
  }

  function toggleTag(id: number, on: boolean) {
    const list = (editing!.tags as number[]) ?? [];
    editing!.tags = on ? [...list, id] : list.filter((t) => t !== id);
  }

  function edit(p: Provider) {
    const copy = $state.snapshot(p) as Provider;
    if (!copy.id) copy.name = copy.implementationName;
    editing = copy;
    extras = draftExtras(copy, instance.type);
    if (!listed.length) extras = {};
    draft = draftOf(copy.fields);
    failures = [];
    message = '';
    passed = false;
    start = JSON.stringify(current());
    pickOpen = false;
    editOpen = true;
    void loadChoices(!copy.id);
  }

  function current(): Provider {
    const p = $state.snapshot(editing) as Provider;
    const out = { ...p, fields: fieldsFrom(p.fields, $state.snapshot(draft)) };
    return listed.length ? (withExtras(out, instance.type, $state.snapshot(extras)) as Provider) : out;
  }

  function show(e: unknown) {
    failures = e instanceof ApiError ? (e.failures as Failure[]) : [];
    message = failures.length ? '' : messageOf(e);
  }

  async function runTest() {
    busy = true;
    passed = false;
    try {
      const c = testCall(base);
      await request(c.method, c.path, current());
      failures = [];
      message = '';
      passed = true;
    } catch (e) {
      show(e);
    } finally {
      busy = false;
    }
  }

  async function save(force: boolean) {
    if (listed.length && missingExtras(instance.type, extras).length) {
      message = 'Choose a root folder and a quality profile.';
      return;
    }
    busy = true;
    passed = false;
    try {
      const p = current();
      const c = saveCall(base, p, force);
      await request(c.method, c.path, p);
      editOpen = false;
      toast(`${p.name} saved`);
      await load();
    } catch (e) {
      show(e);
      if (failures.length && failures.every((f) => f.isWarning)) forceOpen = true;
    } finally {
      busy = false;
    }
  }

  function cancel() {
    const d = closeDecision(busy, JSON.stringify(current()) !== start);
    if (d === 'ask') discardOpen = true;
    else if (d === 'close') editOpen = false;
  }

  async function remove() {
    if (!removing?.id) return;
    const c = deleteCall(base, removing.id);
    await request(c.method, c.path);
    toast(`${removing.name} deleted`);
    await load();
  }

  async function options(action: string) {
    return optionsOf(await request('POST', `${base}/action/${action}`, current()));
  }

  let general = $derived(editing ? otherFailures(failures, editing.fields) : []);
</script>

<div class="bar">
  <h2>{label}</h2>
  <AdvancedToggle />
  {#if tools}
    <button class="btn small" disabled={testing || !items?.length} onclick={testAll}>{testing ? 'Testing…' : 'Test All'}</button>
    <button class="btn small" disabled={!items?.length} onclick={openManage}>Manage</button>
  {/if}
  <button class="btn primary" onclick={openPicker}>Add</button>
</div>

{#if testNote}<Notice kind={testFailed ? 'error' : 'info'}>{testNote}</Notice>{/if}

{#if error}
  <Notice>{label} could not be loaded: {error}</Notice>
{:else if !items}
  <Skeleton rows={3} label="Loading {label}…" />
{:else if items.length === 0}
  <p class="dim">Nothing set up yet.</p>
{:else}
  <table class="list">
    <thead><tr><th>Name</th><th>Type</th>{#if area === 'indexer'}<th>Capabilities</th>{/if}{#if hasPriority && tools}<th>Priority</th>{/if}<th>Status</th><th class="end"><span class="sr">Actions</span></th></tr></thead>
    <tbody>
      {#each items as p (p.id)}
        <tr>
          <td data-label="Name">{p.name}</td>
          <td data-label="Type">{p.implementationName}</td>
          {#if area === 'indexer'}<td data-label="Capabilities">{#each capabilitiesOf(p) as c (c)}<span class="badge">{c}</span> {:else}–{/each}</td>{/if}
          {#if hasPriority && tools}<td data-label="Priority">{p.priority ?? '–'}</td>{/if}
          <td data-label="Status">
            {#if isDisabled(p)}<span class="badge">Disabled</span>{:else}<span class="badge ok">Enabled</span>{/if}
            {#if p.id && results[p.id]}{@const r = results[p.id]}{#if r.ok}<span class="badge ok">Test passed</span>{:else}<span class="badge err" title={r.messages.join(' ')}>Test failed</span><small class="error">{r.messages.join(' ')}</small>{/if}{/if}
          </td>
          <td class="end">
            <button class="btn small" onclick={() => edit(p)}>Edit</button>
            <button class="btn small danger" onclick={() => ((removing = p), (removeOpen = true))}>Delete</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

{#if tools}
  <ConfigArea {instance} path={area} label="Options" embedded bind:dirty />
{/if}

<Dialog bind:open={manageOpen} title="Manage {label}" wide busy={manageBusy}>
  <table class="list">
    <thead><tr><th class="check-col"><span class="sr">Select</span></th><th>Name</th><th>Type</th></tr></thead>
    <tbody>
      {#each items ?? [] as p (p.id)}
        <tr>
          <td class="check-col"><input type="checkbox" aria-label="Select {p.name}" checked={picked.includes(p.id!)} onchange={(e) => togglePicked(p.id!, e.currentTarget.checked)} /></td>
          <td data-label="Name">{p.name}</td>
          <td data-label="Type">{p.implementationName}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  <p class="dim">{picked.length} selected. Settings left on “No change” stay as they are.</p>
  {#each manageFields as m (m.key)}
    <label class="field">
      <span>{m.label}</span>
      <select class="input" bind:value={flags[m.key]}>
        <option value="">No change</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    </label>
  {/each}
  {#if hasPriority}
    <label class="field"><span>Priority</span><input class="input" type="number" min="1" max="50" placeholder="No change" bind:value={priority} /><small class="dim">1 (highest) to 50</small></label>
  {/if}
  <label class="field">
    <span>Tags</span>
    <select class="input" bind:value={tagMode}>
      <option value="">No change</option>
      {#each tagModes as m (m.value)}<option value={m.value}>{m.name}</option>{/each}
    </select>
  </label>
  {#if tagMode}
    <div class="tags" role="group" aria-label="Tags to apply">
      {#each manageTags as t (t.id)}
        <label class="check"><input type="checkbox" checked={tagIds.includes(t.id)} onchange={(e) => (tagIds = e.currentTarget.checked ? [...tagIds, t.id] : tagIds.filter((x) => x !== t.id))} /> {t.label}</label>
      {:else}
        <small class="dim">No tags yet.</small>
      {/each}
    </div>
  {/if}
  {#if manageError}<Notice>{manageError}</Notice>{/if}
  <div class="actions">
    <button type="button" class="btn" disabled={manageBusy} onclick={() => (manageOpen = false)}>Close</button>
    <button type="button" class="btn danger" disabled={manageBusy || picked.length === 0} onclick={() => (deleteManyOpen = true)}>Delete</button>
    <button type="button" class="btn primary" disabled={manageBusy || !canApply} onclick={applyMany}>{manageBusy ? 'Working…' : 'Apply'}</button>
  </div>
</Dialog>

<ConfirmDialog bind:open={deleteManyOpen} title="Delete {picked.length} {label}?" label="Delete" danger onconfirm={deleteMany}>
  <p>The {picked.length} selected entries are removed from {instance.name || instance.id}.</p>
</ConfirmDialog>

<Dialog bind:open={pickOpen} title="Add to {label}">
  {#if pickError}
    <Notice>The choices could not be loaded: {pickError}</Notice>
  {:else if !schemas}
    <Skeleton rows={4} label="Loading the choices…" />
  {:else}
    <div class="choices">
      {#each schemas as s (s.implementation)}<button class="btn" onclick={() => edit(s)}>{s.implementationName}</button>{/each}
    </div>
  {/if}
  <div class="actions"><button class="btn" onclick={() => (pickOpen = false)}>Cancel</button></div>
</Dialog>

<Dialog bind:open={editOpen} title={editing?.id ? `Edit ${editing.name}` : `Add ${editing?.implementationName ?? ''}`} {busy} onrequestclose={cancel}>
  {#if editing}
    <form onsubmit={(e) => (e.preventDefault(), save(false))} novalidate>
      <label class="field"><span>Name</span><input class="input" bind:value={editing.name} /></label>
      {#each switches(editing).filter((s) => !listed.some((x) => x.key === s.key)) as s (s.key)}
        <label class="check"><input type="checkbox" checked={editing[s.key] === true} onchange={(e) => editing && (editing[s.key] = e.currentTarget.checked)} /> {s.label}</label>
      {/each}
      {#if typeof editing.priority === 'number'}
        <label class="field"><span>Priority</span><input class="input" type="number" min="1" max="50" bind:value={editing.priority} /></label>
      {/if}
      {#if listed.length}
        {#each listed as x (x.key)}
          {#if x.kind === 'checkbox'}
            <label class="check"><input type="checkbox" checked={extras[x.key] === true} onchange={(e) => (extras[x.key] = e.currentTarget.checked)} /> {x.label}</label>
          {:else}
            <label class="field">
              <span>{x.label}</span>
              <select class="input" bind:value={extras[x.key]}>
                {#if x.kind === 'root'}
                  {#each roots as r (r.path)}<option value={r.path}>{r.path}</option>{/each}
                  {#if extras[x.key] && !roots.some((r) => r.path === extras[x.key])}<option value={extras[x.key]}>{extras[x.key]}</option>{/if}
                {:else if x.kind === 'profile'}
                  {#each profiles as q (q.id)}<option value={q.id}>{q.name}</option>{/each}
                {:else}
                  {#each x.options ?? [] as o (o.value)}<option value={o.value}>{o.name}</option>{/each}
                {/if}
              </select>
            </label>
          {/if}
        {/each}
      {/if}
      {#if hasTags(editing)}
        <div class="field">
          <span>Tags</span>
          <div class="tags" role="group" aria-label="Tags">
            {#each tags as t (t.id)}
              <label class="check"><input type="checkbox" checked={((editing.tags as number[]) ?? []).includes(t.id)} onchange={(e) => toggleTag(t.id, e.currentTarget.checked)} /> {t.label}</label>
            {:else}
              <small class="dim">No tags yet.</small>
            {/each}
          </div>
        </div>
      {/if}
      {#key editing.implementation}
        <SchemaForm fields={editing.fields} {draft} {failures} original={instance.url} loadOptions={options} />
      {/key}
      {#each general as f, i (i)}<Notice kind={f.isWarning ? 'info' : 'error'}>{f.errorMessage}</Notice>{/each}
      {#if message}<Notice>{message}</Notice>{/if}
      {#if passed}<Notice kind="ok">Test passed.</Notice>{/if}
      {#if editing.infoLink}<p class="dim">{#if safeLink(editing.infoLink)}<a href={safeLink(editing.infoLink)} target="_blank" rel="noopener noreferrer">About {editing.implementationName}</a>{:else}About {editing.implementationName}{/if}</p>{/if}
      <div class="actions">
        <button type="button" class="btn" disabled={busy} onclick={cancel}>Cancel</button>
        <button type="button" class="btn" disabled={busy} onclick={runTest}>{busy ? 'Working…' : 'Test'}</button>
        <button class="btn primary" disabled={busy}>Save</button>
      </div>
    </form>
  {/if}
</Dialog>

<ConfirmDialog bind:open={discardOpen} title="Discard changes?" label="Discard" danger onconfirm={async () => void (editOpen = false)}>
  <p>The changes to {editing?.name} are not saved.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={forceOpen} title="Save with warnings?" label="Save anyway" onconfirm={() => save(true)}>
  <p>The app warns about these settings. Save them anyway?</p>
</ConfirmDialog>

<ConfirmDialog bind:open={removeOpen} title="Delete {removing?.name}?" label="Delete" danger onconfirm={remove}>
  <p>{removing?.name} ({removing?.implementationName}) is removed from {instance.name || instance.id}.</p>
</ConfirmDialog>

<style>
  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: var(--s2);
  }

  .tags {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 0 var(--s3);
  }

  .check-col {
    width: 2rem;
  }

  .badge.err {
    color: var(--err);
  }

  .error {
    display: block;
    color: var(--err);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
