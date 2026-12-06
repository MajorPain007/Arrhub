<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import AddDialog from '../components/AddDialog.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { addUrls, lookupResults, resultFacts, searchable, searchDelay, type Result } from '../lib/add.ts';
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
      <ul class="results">
        {#each results as r (r.key)}
          <li class="result">
            <Poster src={r.poster} title={r.title} width="64px" />
            <div class="text">
              <strong>{r.title}</strong> <span class="dim">{r.year || ''}</span>
              <p class="dim facts">{resultFacts(type, r).join(' · ')}</p>
              {#if r.overview}<p class="dim overview">{r.overview}</p>{/if}
            </div>
            {#if r.id}
              <a class="btn small" href={detail(r)}>Already added</a>
            {:else}
              <button class="btn small primary" onclick={() => choose(r)}><Icon name="plus" size={16} />Add</button>
            {/if}
          </li>
        {/each}
      </ul>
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

  .results {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .result {
    display: flex;
    align-items: center;
    gap: var(--s3);
  }

  .text {
    flex: 1;
    min-width: 0;
  }

  .overview {
    display: -webkit-box;
    margin: var(--s1) 0 0;
    overflow: hidden;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .facts {
    margin: var(--s1) 0 0;
  }
</style>
