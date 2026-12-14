<script lang="ts">
  import { t } from '../lib/i18n.ts';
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
  import { detailHref, hrefFor, parseHash } from '../lib/router.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { instance, term: initial = '' }: { instance: Instance; term?: string } = $props();
  let type = $derived(instance.type as ArrType);
  const urls = $derived(addUrls(type, instance.id));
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

<Toolbar label={t('menu.library')} {segments} />

<div class="page">
  <form class="searchbar" onsubmit={submit}>
    <input class="input" type="search" placeholder={type === 'sonarr' ? t('add.findSeries') : t('add.findMovie')} aria-label={type === 'sonarr' ? t('add.findSeries') : t('add.findMovie')} bind:value={term} oninput={typing} />
    <button class="btn primary" type="submit" disabled={!searchable(term)}><Icon name="search" size={16} />{t('add.search')}</button>
  </form>
  <p class="dim">{t('add.hint')} <a href={hrefFor({ page: 'app', id: instance.id, area: 'library', sub: 'import' })}>{t('add.importExisting')}</a></p>

  {#if searchError}<Notice>{t('release.failed', { error: searchError })}</Notice>{/if}
  {#if searching}<Skeleton rows={3} label={t('add.searching')} />{/if}

  {#if results && !searching}
    {#if results.length === 0}
      <p class="dim">{t('add.noResults')}</p>
    {:else}
      <ResultList {results} {type} status={(r) => (r.id ? { label: t('add.inLibrary'), href: detailHref(instance.id, r.id) } : null)} onadd={choose} />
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
