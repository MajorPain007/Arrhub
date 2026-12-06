<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import AddDialog from '../components/AddDialog.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import ResultList from '../components/ResultList.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { addUrls, lookupResults, searchable, searchDelay, type Result } from '../lib/add.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { segmentsOf } from '../lib/menu.ts';
  import { hrefFor, parseHash } from '../lib/router.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { instance, term: initial = '' }: { instance: Instance; term?: string } = $props();
  let type = $derived(instance.type as ArrType);
  const urls = $derived(addUrls(type, instance.id));
  const noun = $derived(type === 'sonarr' ? 'series' : 'movie');
  let term = $state(untrack(() => initial));
  let results = $state<Result[] | null>(null);
  let searching = $state(false);
  let searchError = $state('');
  let picked = $state<Result | null>(null);
  let open = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop: AbortController | undefined;

  onDestroy(() => {
    clearTimeout(timer);
    stop?.abort();
  });

  const detail = (r: Result) => hrefFor({ page: 'app', id: instance.id, area: 'library', item: r.id });

  $effect(() => {
    if (initial) untrack(() => void lookup());
  });

  async function lookup() {
    stop?.abort();
    const q = term.trim();
    if (!searchable(q)) {
      searching = false;
      results = null;
      return;
    }
    const mine = (stop = new AbortController());
    searching = true;
    searchError = '';
    try {
      const raw = await request<Record<string, unknown>[]>('GET', urls.lookup + encodeURIComponent(q), undefined, mine.signal);
      results = lookupResults(type, raw, instance.id).slice(0, 20);
    } catch (err) {
      if (!mine.signal.aborted) {
        results = null;
        searchError = messageOf(err);
      }
    } finally {
      if (!mine.signal.aborted) searching = false;
    }
  }

  function choose(r: Result) {
    picked = r;
    open = true;
  }

  function typing() {
    clearTimeout(timer);
    timer = setTimeout(() => void lookup(), searchDelay);
  }

  function submit(e: Event) {
    e.preventDefault();
    clearTimeout(timer);
    void lookup();
  }

  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));
</script>

<Toolbar label="Library" {segments} />

<div class="page">
  <form class="searchbar" onsubmit={submit}>
    <input class="input" type="search" placeholder="Search for a {noun} to add" aria-label="Search for a {noun} to add" bind:value={term} oninput={typing} />
    <button class="btn primary" type="submit" disabled={!searchable(term)}><Icon name="search" size={16} />Search</button>
  </form>
  <p class="dim">Enter at least 3 characters, the search starts while you type. Want to add folders that are already on the disk? <a href={hrefFor({ page: 'app', id: instance.id, area: 'library', sub: 'import' })}>Import existing library</a></p>

  {#if searchError}<Notice>The search failed: {searchError}</Notice>{/if}
  {#if searching}<Skeleton rows={3} label="Searching…" />{/if}

  {#if results && !searching}
    {#if results.length === 0}
      <p class="dim">No results</p>
    {:else}
      <ResultList {results} {type} status={(r) => (r.id ? { label: 'Already added', href: detail(r) } : null)} onadd={choose} />
    {/if}
  {/if}
</div>

<AddDialog bind:open {instance} result={picked} />

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    max-width: 900px;
  }

  .searchbar {
    display: flex;
    gap: var(--s2);
  }
</style>
