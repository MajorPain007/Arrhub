<script lang="ts">
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Empty from '../components/Empty.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { posterUrl, send } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { segmentsOf } from '../lib/menu.ts';
  import { parseHash } from '../lib/router.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { when } from '../lib/tokens.ts';
  import { searchAll, searchSelected, wantedPageCount, wantedRows, wantedUrl, type ArrType, type Kind, type WantedPage } from '../lib/wanted.ts';

  let { instance, kind }: { instance: Instance; kind: Kind } = $props();
  let type = $derived(instance.type as ArrType);
  let page = $state(1);
  let data = $state<WantedPage | null>(null);
  let error = $state('');
  let actionError = $state('');
  let busy = $state(false);
  let selected = $state<number[]>([]);
  let allOpen = $state(false);
  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));

  let rows = $derived(data ? wantedRows(type, data) : []);
  let allSelected = $derived(rows.length > 0 && rows.every((r) => selected.includes(r.id)));
  const label = (k: Kind) => (k === 'missing' ? 'Missing' : 'Cutoff Unmet');

  let latest = 0;

  async function load() {
    const mine = ++latest;
    try {
      const fresh = await request<WantedPage>('GET', wantedUrl(type, instance.id, kind, page));
      if (mine !== latest) return;
      data = fresh;
      error = '';
    } catch (e) {
      if (mine === latest) error = messageOf(e);
    }
  }

  $effect(() => {
    void [kind, page];
    data = null;
    selected = [];
    void load();
  });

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
      const noun = type === 'sonarr' ? 'episode' : 'movie';
      toast(`Search started for ${selected.length} ${noun}${selected.length === 1 ? '' : 's'}`);
    } catch (e) {
      actionError = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function searchEverything() {
    actionError = '';
    await send(searchAll(type, instance.id, kind));
    toast(`Search started for all ${label(kind)} items`);
  }
</script>

<Toolbar
  label="Wanted"
  {segments}
  actions={[
    { label: 'Search selected', icon: 'select', disabled: busy || selected.length === 0, onclick: searchChosen },
    { label: 'Search all', icon: 'search', disabled: busy, onclick: () => (allOpen = true) },
  ]}
/>
<div class="page">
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
      <label class="row rise" style:--i={i}>
        <input type="checkbox" checked={selected.includes(row.id)} onchange={() => toggle(row.id)} aria-label="Select {row.title} {row.detail}" />
        <Poster src={posterUrl({ instance: instance.id, seriesId: row.seriesId, movieId: row.movieId })} title={row.title} width="40px" />
        <span class="meta">
          <span class="name">{row.title} <span class="dim">{row.detail}</span></span>
          {#if row.date}<span class="facts dim">{when(row.date)}</span>{/if}
        </span>
      </label>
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
  <p>{instance.name || instance.id} searches every monitored {kind === 'missing' ? 'missing' : 'cutoff unmet'} {type === 'sonarr' ? 'episode' : 'movie'} {data ? `(${data.totalRecords})` : ''}. This can send many requests to your indexers.</p>
</ConfirmDialog>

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

  .row {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    box-shadow: var(--lg-edge);
    background-image: var(--lg-shine);
    cursor: pointer;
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
    font-size: var(--fs-s);
  }

  .pager {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--s3);
  }

  @media (max-width: 768px) {
  }
</style>
