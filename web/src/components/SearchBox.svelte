<script lang="ts">
  import Icon from './Icon.svelte';
  import Poster from './Poster.svelte';
  import { posterUrl } from '../lib/activity.ts';
  import { request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { loadLists, type SearchList } from '../lib/library.ts';
  import { detailHref } from '../lib/router.ts';
  import { addTargets, libraryCache, moveActive, partialNote, searchHits, slashFocuses } from '../lib/search.ts';

  let { instances, current, compact = false, mid = false }: { instances: Instance[] | null; current: string; compact?: boolean; mid?: boolean } = $props();
  let term = $state('');
  let open = $state(false);
  let active = $state(-1);
  let loaded = $state<{ lists: SearchList[]; failed: number } | null>(null);
  let failure = $state('');
  let input: HTMLInputElement | undefined = $state();
  let root: HTMLElement | undefined = $state();
  let lupe: HTMLButtonElement | undefined = $state();

  const cachedLists = libraryCache(async () => {
    const loadedLists = await loadLists(instances ?? [], (url) => request<never[]>('GET', url));
    if (loadedLists.failed && loadedLists.failed === loadedLists.lists.length) throw new Error(t('overview.librariesFailed'));
    return loadedLists;
  }, 60_000);

  let lists = $derived(loaded?.lists ?? null);
  let hits = $derived(lists ? searchHits(lists, term, undefined, current) : []);
  let note = $derived(loaded ? partialNote(loaded.failed, loaded.lists.length) : '');
  let targets = $derived(addTargets(instances ?? [], term));
  let showing = $derived(open && term.trim() !== '');
  const optionId = (n: number) => `search-hit-${n}`;
  const href = (h: (typeof hits)[number]) => detailHref(h.instance, h.id);

  async function focused() {
    if (!instances) return;
    try {
      loaded = await cachedLists();
      failure = '';
    } catch {
      failure = t('overview.librariesFailed');
    }
  }

  $effect(() => {
    if (open && instances && loaded === null && !failure) void focused();
  });

  function close() {
    open = false;
    active = -1;
    term = '';
    input?.blur();
  }

  function keydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = moveActive(active, e.key, hits.length);
    } else if (e.key === 'Enter' && showing && hits.length) {
      e.preventDefault();
      location.hash = href(hits[active < 0 ? 0 : active]);
      close();
    } else if (e.key === 'Escape') {
      close();
      lupe?.focus();
    }
  }

  function window_(e: KeyboardEvent) {
    if (slashFocuses({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, target: e.target as HTMLElement | null })) {
      e.preventDefault();
      open = true;
      input?.focus();
    }
  }
</script>

<svelte:window onkeydown={window_} onclick={(e) => !root?.contains(e.target as Node) && (open = false)} />

<div class="search" class:open class:compact class:mid bind:this={root}>
  <button class="btn ghost lupe" aria-label={t('search.label')} bind:this={lupe} onclick={() => { open = true; queueMicrotask(() => input?.focus()); }}><Icon name="search" size={20} /></button>
  <div class="box" role="search">
    <input
      class="input"
      type="search"
      placeholder={t('search.all')}
      aria-label={t('search.all')}
      autocomplete="off"
      bind:this={input}
      bind:value={term}
      oninput={() => ((open = true), (active = -1))}
      onfocus={() => ((open = true), void focused())}
      aria-controls="search-results"
      aria-activedescendant={active >= 0 ? optionId(active) : undefined}
      onkeydown={keydown}
    />
    <button class="btn ghost close" aria-label={t('search.close')} onclick={close}>{t('common.close')}</button>
    {#if showing}
      <div class="results" id="search-results" role="listbox" aria-label={t('search.results')}>
        {#if failure}
          <p class="dim note">{failure}</p>
        {:else if lists === null}
          <p class="dim note">{t('common.loading')}</p>
        {:else if hits.length}
          {#if note}<p class="dim note">{note}</p>{/if}
          {#each hits as h, n (h.instance + '/' + h.id)}
            <a class="hit" id={optionId(n)} class:active={n === active} role="option" aria-selected={n === active} href={href(h)} onclick={close}>
              <Poster src={posterUrl({ instance: h.instance, seriesId: h.id })} title={h.title} width="32px" />
              <span class="name">{h.title}</span>
              <span class="dim">{h.year || ''}</span>
              <span class="badge">{h.name}</span>
            </a>
          {/each}
        {:else}
          {#if note}<p class="dim note">{note}</p>{/if}
          <p class="dim note">{t('search.noMatch', { term: term.trim() })}</p>
          <p class="note">{t('search.addTo', { term: term.trim() })}</p>
          {#each targets as target (target.instance)}
            <a class="hit" href={target.href} onclick={close}><Icon name="plus" size={16} /><span class="name">{target.name}</span></a>
          {/each}
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .search {
    position: relative;
  }

  .box {
    position: relative;
    display: none;
  }

  .search.open .box {
    display: block;
  }

  .input {
    width: 100%;
  }

  .close {
    display: none;
  }

  .results {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    width: min(440px, 92vw);
    max-height: 70vh;
    padding: 4px;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel2);
    box-shadow: 0 8px 24px var(--shade);
  }

  .note {
    padding: var(--s2) var(--s3);
  }

  .hit {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s1) var(--s3);
    border-radius: 4px;
    color: var(--txt);
  }

  .hit:hover,
  .hit.active {
    background: var(--hover);
    color: var(--acc);
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (min-width: 769px) {
    .lupe {
      display: none;
    }

    .search {
      flex: 0 1 260px;
      min-width: 140px;
    }

    .box {
      display: block;
      width: 100%;
    }

    .search.mid {
      flex-basis: 180px;
    }

    .search.compact .lupe {
      display: inline-flex;
      width: var(--tap);
      min-width: var(--tap);
      min-height: var(--tap);
      padding: 0;
    }

    .search.compact {
      flex: none;
      min-width: 0;
    }

    .search.compact .box {
      display: none;
    }

    .search.compact.open .box {
      position: fixed;
      top: 0;
      right: 0;
      z-index: 40;
      display: flex;
      align-items: center;
      gap: var(--s2);
      width: min(420px, 100%);
      height: var(--header);
      padding: 0 var(--s3);
      border-radius: var(--float-radius);
      background: var(--panel);
    }

    .search.compact.open .close {
      display: inline-flex;
    }

    .search.compact.open .input {
      flex: 1;
      width: auto;
      min-width: 0;
    }

    .search.compact .results {
      position: fixed;
      top: var(--header);
      right: var(--s3);
    }
  }

  @media (max-width: 768px) {
    .search.open .box {
      position: fixed;
      top: 0;
      right: 0;
      left: 0;
      z-index: 40;
      display: flex;
      align-items: center;
      gap: var(--s2);
      height: var(--header);
      padding: 0 var(--s2);
      border-radius: var(--float-radius-phone);
      background: var(--panel);
    }

    .search.open .close {
      display: inline-flex;
    }

    .search.open .input {
      flex: 1;
      width: auto;
      min-width: 0;
    }

    .results {
      position: fixed;
      top: calc(var(--header) + var(--float-gap));
      right: var(--s2);
      left: var(--s2);
      width: auto;
    }

    .lupe {
      min-width: var(--tap);
      min-height: var(--tap);
    }
  }
</style>
