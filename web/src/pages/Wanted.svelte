<script lang="ts">
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Empty from '../components/Empty.svelte';
  import FieldPicker from '../components/FieldPicker.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { posterUrl, send } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { segmentsOf } from '../lib/menu.ts';
  import { read, write } from '../lib/pick.ts';
  import { live, watchQueue } from '../lib/queue.svelte.ts';
  import { hrefFor, parseHash } from '../lib/router.ts';
  import { startSearch } from '../lib/searches.svelte.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import {
    defaultWantedView,
    interactiveTarget,
    manualImportRoute,
    rowRoute,
    searchAll,
    searchSelected,
    storedWantedFields,
    unmonitorCall,
    wantedCells,
    wantedFields,
    wantedFieldsKey,
    wantedPageCount,
    wantedRows,
    wantedSorts,
    wantedUrl,
    type ArrType,
    type Kind,
    type WantedFilter,
    type WantedPage,
    type WantedRow,
  } from '../lib/wanted.ts';

  let { instance, kind }: { instance: Instance; kind: Kind } = $props();
  let type = $derived(instance.type as ArrType);
  let page = $state(1);
  let data = $state<WantedPage | null>(null);
  let error = $state('');
  let actionError = $state('');
  let busy = $state(false);
  let selected = $state<number[]>([]);
  let allOpen = $state(false);
  let unmonitorOpen = $state(false);
  let optioning = $state(false);
  let filter = $state<WantedFilter>('monitored');
  const startView = () => defaultWantedView(instance.type as ArrType);
  const fieldsKey = () => `${wantedFieldsKey(instance.type as ArrType)}.${kind}`;
  let sortKey = $state(startView().sortKey);
  let direction = $state(startView().direction);
  const startFields = () => storedWantedFields(instance.type as ArrType, kind, read(fieldsKey()));
  let fields = $state(startFields());
  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));

  let rows = $derived(data ? wantedRows(type, data) : []);
  let cells = $derived(new Map((data?.records ?? []).map((r) => [r.id, wantedCells(type, kind, r, { instance: instance.id, queue: live.queue?.items ?? [] })])));
  let allSelected = $derived(rows.length > 0 && rows.every((r) => selected.includes(r.id)));
  const label = (k: Kind) => (k === 'missing' ? 'Missing' : 'Cutoff Unmet');
  const noun = $derived(type === 'sonarr' ? 'episode' : 'movie');

  const labeled = ['inCinemas', 'digital', 'physical', 'runtime', 'lastSearched'];

  let latest = 0;

  async function load() {
    const mine = ++latest;
    try {
      const fresh = await request<WantedPage>('GET', wantedUrl(type, instance.id, kind, page, { filter, sortKey, direction }));
      if (mine !== latest) return;
      data = fresh;
      error = '';
    } catch (e) {
      if (mine === latest) error = messageOf(e);
    }
  }

  $effect(() => {
    void [kind, page, filter, sortKey, direction];
    data = null;
    selected = [];
    void load();
  });

  $effect(() => watchQueue());

  function setFields(next: string[]) {
    fields = storedWantedFields(type, kind, JSON.stringify(next));
    write(fieldsKey(), fields);
  }

  function restart(set: () => void) {
    set();
    page = 1;
  }

  function toggle(id: number) {
    selected = selected.includes(id) ? selected.filter((i) => i !== id) : [...selected, id];
  }

  function toggleAll() {
    selected = allSelected ? [] : rows.map((r) => r.id);
  }

  async function searchChosen() {
    busy = true;
    try {
      await send(searchSelected(type, instance.id, selected));
      actionError = '';
      toast(`Search started for ${selected.length} ${noun}${selected.length === 1 ? '' : 's'}`);
    } catch (e) {
      actionError = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function searchOne(row: WantedRow) {
    busy = true;
    try {
      await send(searchSelected(type, instance.id, [row.id]));
      actionError = '';
      toast(`Search started for ${row.title} ${row.detail}`);
    } catch (e) {
      actionError = messageOf(e);
    } finally {
      busy = false;
    }
  }

  const interactive = (row: WantedRow) => startSearch(instance.id, type, interactiveTarget(type, row), `${row.title} · ${row.detail}`);

  async function searchEverything() {
    actionError = '';
    await send(searchAll(type, instance.id, kind));
    toast(`Search started for all ${label(kind)} items`);
  }

  async function unmonitor() {
    const ids = selected;
    actionError = '';
    await send(unmonitorCall(type, instance.id, ids));
    selected = [];
    toast(`${ids.length} ${noun}${ids.length === 1 ? '' : 's'} unmonitored`);
    await load();
  }
</script>

<Toolbar
  label="Wanted"
  {segments}
  actions={[
    { label: 'Search selected', icon: 'check', disabled: busy || selected.length === 0, onclick: searchChosen },
    { label: 'Search all', icon: 'search', disabled: busy, onclick: () => (allOpen = true) },
    { label: 'Unmonitor Selected', icon: 'bookmark', disabled: busy || selected.length === 0, onclick: () => (unmonitorOpen = true) },
    { label: 'Manual Import', icon: 'inbox', onclick: () => (location.hash = hrefFor(manualImportRoute(instance.id))) },
    { label: 'Options', icon: 'settings', onclick: () => (optioning = true) },
  ]}
/>
<div class="page">
  <div class="filters">
    <label class="field"><span>Filter</span>
      <select class="input" value={filter} onchange={(e) => restart(() => (filter = e.currentTarget.value as WantedFilter))}>
        <option value="monitored">Monitored</option>
        <option value="unmonitored">Unmonitored</option>
      </select>
    </label>
    <label class="field"><span>Sort by</span>
      <select class="input" value={sortKey} onchange={(e) => restart(() => (sortKey = e.currentTarget.value))}>
        {#each wantedSorts(type) as o (o.key)}<option value={o.key}>{o.label}</option>{/each}
      </select>
    </label>
    <button class="btn small" aria-label="Sort {direction === 'ascending' ? 'descending' : 'ascending'}" onclick={() => restart(() => (direction = direction === 'ascending' ? 'descending' : 'ascending'))}>
      <Icon name="sort" size={16} />{direction === 'ascending' ? 'Ascending' : 'Descending'}
    </button>
  </div>
  {#if error}
    <Notice>The list could not be loaded: {error}</Notice>
  {/if}
  {#if actionError}
    <Notice>{actionError}</Notice>
  {/if}

  {#if data === null && !error}
    <Skeleton rows={3} label="Loading {label(kind)}…" />
  {:else if data && rows.length === 0}
    <Empty icon="check" text="Nothing is {kind === 'missing' ? 'missing' : 'below the cutoff'}" />
  {/if}

  {#if rows.length > 0}
    <label class="check"><input type="checkbox" checked={allSelected} onchange={toggleAll} />Select all on this page ({data?.totalRecords} in total)</label>
  {/if}
  <div class="list">
    {#each rows as row, i (row.id)}
      {@const cell = cells.get(row.id)}
      <div class="row scrim rise" style:--i={i}>
        <input type="checkbox" checked={selected.includes(row.id)} onchange={() => toggle(row.id)} aria-label="Select {row.title} {row.detail}" />
        <a class="thumb" href={hrefFor(rowRoute(type, instance.id, row))} tabindex="-1" aria-hidden="true"><Poster src={posterUrl({ instance: instance.id, seriesId: row.seriesId, movieId: row.movieId })} title={row.title} width="40px" /></a>
        <span class="meta">
          <span class="name"><a class="link" href={hrefFor(rowRoute(type, instance.id, row))}>{row.title}</a> <span class="dim">{row.detail}</span></span>
          <span class="facts dim">
            {#each wantedFields(type, kind).filter((f) => fields.includes(f.key)) as f (f.key)}
              {#if cell?.[f.key]}<span title={f.label}>{labeled.includes(f.key) ? `${f.label}: ` : ''}{cell[f.key]}</span>{/if}
            {/each}
          </span>
        </span>
        <span class="buttons">
          <button class="btn small ghost" title="Automatic search" aria-label="Automatic search {row.title} {row.detail}" disabled={busy} onclick={() => searchOne(row)}><Icon name="search" size={16} /></button>
          <button class="btn small ghost" title="Interactive search" aria-label="Interactive search {row.title} {row.detail}" onclick={() => interactive(row)}><Icon name="user" size={16} /></button>
        </span>
      </div>
    {/each}
  </div>

  {#if data && wantedPageCount(data) > 1}
    <div class="pager">
      <button class="btn small" disabled={page <= 1} onclick={() => (page -= 1)}>Previous</button>
      <span class="dim">Page {data.page} of {wantedPageCount(data)}</span>
      <button class="btn small" disabled={page >= wantedPageCount(data)} onclick={() => (page += 1)}>Next</button>
    </div>
  {/if}
</div>

<ConfirmDialog bind:open={allOpen} title="Search all {label(kind)} items?" label="Search all" onconfirm={searchEverything}>
  <p>{instance.name || instance.id} searches every monitored {kind === 'missing' ? 'missing' : 'cutoff unmet'} {noun} {data ? `(${data.totalRecords})` : ''}. This can send many requests to your indexers.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={unmonitorOpen} title="Unmonitor {selected.length} {noun}{selected.length === 1 ? '' : 's'}?" label="Unmonitor" onconfirm={unmonitor}>
  <p>{instance.name || instance.id} stops looking for {selected.length === 1 ? 'this' : 'these'} {noun}{selected.length === 1 ? '' : 's'}. No file is touched, you can monitor {selected.length === 1 ? 'it' : 'them'} again later.</p>
</ConfirmDialog>

<FieldPicker bind:open={optioning} title="Wanted options" options={wantedFields(type, kind)} value={fields} onchange={setFields} />

<style>
  .page,
  .list {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    max-width: 1100px;
  }

  input[type='checkbox'] {
    flex: none;
    width: 18px;
    height: 18px;
    accent-color: var(--acc);
  }

  .thumb {
    display: block;
    flex: none;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    box-shadow: var(--lg-edge);
  }

  .link {
    color: inherit;
  }

  .link:hover {
    color: var(--acc-hover);
    text-decoration: underline;
  }

  .buttons {
    display: flex;
    flex: none;
    gap: var(--s1);
    margin-left: auto;
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--s3);
  }

  .meta {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--s1);
    min-width: 0;
  }

  .name {
    overflow-wrap: anywhere;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1) var(--s3);
    font-size: var(--fs-s);
  }

  .pager {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--s3);
  }
</style>
