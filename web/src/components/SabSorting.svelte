<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { sabCategories } from '../lib/activity.ts';
  import { deleteCall, listOf, previewCall, sabRun, sectionCall, sorterCall, sorterDraftOf, sortPatternKey, sortTypes, type SorterDraft } from '../lib/sab.ts';
  import { toast } from '../lib/toast.svelte.ts';

  type Sorter = Record<string, unknown>;

  let { instance }: { instance: string } = $props();
  let items = $state<Sorter[] | null>(null);
  let categories = $state<string[]>([]);
  let error = $state('');
  let open = $state(false);
  let name = $state('');
  let draft = $state<SorterDraft>(sorterDraftOf());
  let message = $state('');
  let sample = $state('Show.Name.S01E05.Episode.Name.1080p.WEB.H264-GRP');
  let preview = $state('');
  let busy = $state(false);
  let removing = $state<Sorter | null>(null);
  let removeOpen = $state(false);

  async function load() {
    try {
      items = listOf(await sabRun(sectionCall(instance, 'sorters')), 'sorters');
      categories = (await request<{ categories?: string[] }>('GET', sabCategories(instance).path)).categories ?? [];
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  function edit(s?: Sorter) {
    preview = '';
    name = s ? String(s.name) : '';
    draft = sorterDraftOf(s);
    message = '';
    open = true;
  }

  function toggle(list: string[], value: string, on: boolean): string[] {
    return on ? [...list, value] : list.filter((v) => v !== value);
  }

  async function save(d: SorterDraft = $state.snapshot(draft), keep = name) {
    busy = true;
    message = '';
    try {
      await sabRun(sorterCall(instance, d, keep));
      open = false;
      toast('Sorter saved');
      await load();
    } catch (e) {
      message = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function remove() {
    await sabRun(deleteCall(instance, 'sorters', String(removing!.name)));
    toast(`${removing!.name} deleted`);
    await load();
  }

  const typeNames = (s: Sorter) => ((s.sort_type as number[] | undefined) ?? []).map((t) => sortTypes.find((o) => o.value === String(t))?.name ?? t).join(', ');

  async function showPreview() {
    try {
      const a = await request<{ result?: unknown; status?: unknown }>('GET', previewCall(instance, $state.snapshot(draft), sample).path);
      preview = typeof a.result === 'string' ? a.result : 'SABnzbd could not evaluate the sort string';
    } catch (e) {
      preview = messageOf(e);
    }
  }
</script>

<div class="bar">
  <h2>Sorting</h2>
  <button class="btn primary" onclick={() => edit()}>Add Sorter</button>
</div>

{#if message && !open}<Notice>{message}</Notice>{/if}

{#if error}
  <Notice>Sorters could not be loaded: {error}</Notice>
{:else if !items}
  <Skeleton rows={3} label="Loading Sorters…" />
{:else if items.length === 0}
  <p class="dim">No sorters yet.</p>
{:else}
  <table class="list">
    <thead><tr><th>Sorter</th><th>Pattern</th><th>Categories</th><th>Types</th><th>Active</th><th class="end"><span class="sr">Actions</span></th></tr></thead>
    <tbody>
      {#each items as s (s.name)}
        <tr>
          <td data-label="Sorter">{s.name}</td>
          <td data-label="Pattern" class="wrap">{s.sort_string}</td>
          <td data-label="Categories">{((s.sort_cats as string[] | undefined) ?? []).join(', ')}</td>
          <td data-label="Types">{typeNames(s)}</td>
          <td data-label="Active"><button class="btn small" disabled={busy} aria-label="{s.is_active ? 'Disable' : 'Enable'} {s.name}" onclick={() => save({ ...sorterDraftOf(s), is_active: !s.is_active }, String(s.name))}>{s.is_active ? 'On' : 'Off'}</button></td>
          <td class="end">
            <button class="btn small" onclick={() => edit(s)}>Edit</button>
            <button class="btn small danger" onclick={() => ((removing = s), (removeOpen = true))}>Delete</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<Dialog bind:open title={name ? `Edit ${name}` : 'Add Sorter'} {busy}>
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    <div class="field"><label for="sort-name">Name</label><input id="sort-name" class="input" bind:value={draft.name} disabled={!!name} autocomplete="off" /></div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.is_active} /> Active</label></div>
    <div class="field"><label for="sort-string">Sort string</label><input id="sort-string" class="input" bind:value={draft.sort_string} autocapitalize="none" spellcheck="false" /><small class="dim">For example %sn/Season %s/%sn - S%0sE%0e - %en.%ext</small></div>
    <div class="field">
      <span>Types</span>
      <div class="choices" role="group" aria-label="Types">
        {#each sortTypes as t (t.value)}<label class="check"><input type="checkbox" checked={draft.sort_type.includes(t.value)} onchange={(e) => (draft.sort_type = toggle(draft.sort_type, t.value, e.currentTarget.checked))} /> {t.name}</label>{/each}
      </div>
    </div>
    <div class="field">
      <span>Categories</span>
      <div class="choices" role="group" aria-label="Categories">
        {#each categories as c (c)}<label class="check"><input type="checkbox" checked={draft.sort_cats.includes(c.toLowerCase())} onchange={(e) => (draft.sort_cats = toggle(draft.sort_cats, c.toLowerCase(), e.currentTarget.checked))} /> {c === '*' ? 'Default (*)' : c}</label>{/each}
      </div>
    </div>
    <div class="field"><label for="sort-min">Minimum file size</label><input id="sort-min" class="input" bind:value={draft.min_size} /></div>
    <div class="field"><label for="sort-multi">Multipart label</label><input id="sort-multi" class="input" bind:value={draft.multipart_label} /></div>
    <div class="field">
      <label for="sort-sample">Preview with this job name</label>
      <input id="sort-sample" class="input" bind:value={sample} autocapitalize="none" spellcheck="false" />
      <button type="button" class="btn small" disabled={!draft.sort_string.trim()} onclick={showPreview}>Preview</button>
      {#if preview}<small class="dim preview">{preview}</small>{/if}
    </div>
    <details class="key">
      <summary>Pattern key</summary>
      {#each sortPatternKey as g (g.label)}
        <table class="list">
          <thead><tr><th>{g.label}</th><th>Pattern</th><th>Result</th></tr></thead>
          <tbody>
            {#each g.rows as r (r.patterns[0])}<tr><td data-label="Meaning">{r.meaning}</td><td data-label="Pattern"><code>{r.patterns.join('  ')}</code></td><td data-label="Result">{r.result}</td></tr>{/each}
          </tbody>
        </table>
      {/each}
      <small class="dim">More about sorting and the GuessIt properties in the <a class="link" href="https://sabnzbd.org/wiki/configuration/5.1/sorting" target="_blank" rel="noreferrer noopener">SABnzbd wiki</a>.</small>
    </details>
    {#if message}<Notice>{message}</Notice>{/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>Cancel</button>
      <button class="btn primary" disabled={busy || !draft.name.trim() || !draft.sort_string.trim()}>Save</button>
    </div>
  </form>
</Dialog>

<ConfirmDialog bind:open={removeOpen} title="Delete {removing?.name}?" label="Delete" danger onconfirm={remove}>
  <p>The sorter is removed from SABnzbd.</p>
</ConfirmDialog>

<style>
  .preview {
    overflow-wrap: anywhere;
  }

  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 0 var(--s3);
  }

  .wrap {
    overflow-wrap: anywhere;
  }

  .key {
    margin-bottom: var(--s3);
  }

  .key code {
    white-space: pre-wrap;
  }
</style>
