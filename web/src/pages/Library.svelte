<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { posterUrl, size } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { filterItems, libraryItems, libraryUrls, noFilter, sortItems, statuses, type Filter, type LibItem, type Named, type SortKey, type Tag } from '../lib/library.ts';
  import { hrefFor } from '../lib/router.ts';
  import { when } from '../lib/tokens.ts';
  import type { ArrType } from '../lib/wanted.ts';

  const viewKey = 'arrhub.library.view';

  let { instance }: { instance: Instance } = $props();
  let type = $derived(instance.type as ArrType);
  let items = $state<LibItem[] | null>(null);
  let profiles = $state<Named[]>([]);
  let tags = $state<Tag[]>([]);
  let error = $state('');
  let filter = $state<Filter>({ ...noFilter });
  let sortKey = $state<SortKey>('title');
  let direction = $state<'asc' | 'desc'>('asc');
  let view = $state<'table' | 'grid'>(stored());

  let shown = $derived(sortItems(filterItems(items ?? [], filter), sortKey, direction));
  let profileName = $derived(new Map(profiles.map((p) => [p.id, p.name])));
  let tagName = $derived(new Map(tags.map((t) => [t.id, t.label])));
  const noun = $derived(type === 'sonarr' ? 'series' : 'movies');
  const href = (i: LibItem) => hrefFor({ page: 'instance', id: instance.id, item: i.id });
  const cover = (i: LibItem) => posterUrl({ instance: instance.id, seriesId: i.id });

  function stored(): 'table' | 'grid' {
    try {
      return localStorage.getItem(viewKey) === 'grid' ? 'grid' : 'table';
    } catch {
      return 'table';
    }
  }

  function show(v: 'table' | 'grid') {
    view = v;
    try {
      localStorage.setItem(viewKey, v);
    } catch {}
  }

  async function load() {
    const urls = libraryUrls(type, instance.id);
    try {
      const [raw, p, t] = await Promise.all([request<never[]>('GET', urls.items), request<Named[]>('GET', urls.profiles), request<Tag[]>('GET', urls.tags)]);
      items = libraryItems(type, raw);
      profiles = p;
      tags = t;
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  $effect(() => {
    void load();
  });
</script>

<div class="page">
  <div class="bar">
    {#if items}<span class="dim">{shown.length} of {items.length} {noun}</span>{/if}
    <span class="switch" role="group" aria-label="View">
      <button class="btn small" class:primary={view === 'table'} aria-pressed={view === 'table'} onclick={() => show('table')}>Table</button>
      <button class="btn small" class:primary={view === 'grid'} aria-pressed={view === 'grid'} onclick={() => show('grid')}>Posters</button>
    </span>
  </div>

  {#if error}
    <Notice>The library could not be loaded: {error}</Notice>
  {/if}

  {#if items === null && !error}
    <Skeleton rows={4} label="Loading the library…" />
  {/if}

  {#if items}
    <div class="filters">
      <input class="input search" type="search" placeholder="Search the title" aria-label="Search the title" bind:value={filter.query} />
      <select class="input" aria-label="Monitored" bind:value={filter.monitored}>
        <option value="all">Monitored: all</option>
        <option value="yes">Monitored</option>
        <option value="no">Not monitored</option>
      </select>
      <select class="input" aria-label="Status" bind:value={filter.status}>
        <option value="">Status: all</option>
        {#each statuses(items) as s (s)}<option value={s}>{s}</option>{/each}
      </select>
      <select class="input" aria-label="Quality profile" bind:value={filter.profile}>
        <option value={0}>Profile: all</option>
        {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
      </select>
      <select class="input" aria-label="Tag" bind:value={filter.tag}>
        <option value={0}>Tag: all</option>
        {#each tags as t (t.id)}<option value={t.id}>{t.label}</option>{/each}
      </select>
      <label class="check"><input type="checkbox" bind:checked={filter.missing} />Missing only</label>
      <span class="sort">
        <select class="input" aria-label="Sort by" bind:value={sortKey}>
          <option value="title">Sort: Title</option>
          <option value="added">Sort: Added</option>
          <option value="year">Sort: Year</option>
          <option value="size">Sort: Size</option>
        </select>
        <button class="btn small" aria-label={direction === 'asc' ? 'Ascending' : 'Descending'} title={direction === 'asc' ? 'Ascending' : 'Descending'} onclick={() => (direction = direction === 'asc' ? 'desc' : 'asc')}>
          <Icon name="chevron" size={16} />{direction === 'asc' ? 'Asc' : 'Desc'}
        </button>
      </span>
    </div>

    {#if items.length === 0}
      <p class="dim">This instance has no {noun} yet</p>
    {:else if shown.length === 0}
      <p class="dim">No {noun} match these filters</p>
    {:else if view === 'grid'}
      <div class="grid">
        {#each shown as i (i.id)}
          <a class="card" href={href(i)}>
            <Poster src={cover(i)} title={i.title} lift />
            <span class="name">{i.title}</span>
            <span class="dim small">{i.year || ''}{i.monitored ? '' : ' · not monitored'}</span>
          </a>
        {/each}
      </div>
    {:else}
      <table class="list">
        <thead>
          <tr><th></th><th>Title</th><th>Year</th><th>Status</th><th>{type === 'sonarr' ? 'Episodes' : 'File'}</th><th>Profile</th><th>Tags</th><th>Size</th><th>Added</th></tr>
        </thead>
        <tbody>
          {#each shown as i (i.id)}
            <tr>
              <td class="thumb"><Poster src={cover(i)} title={i.title} width="36px" /></td>
              <td data-label="Title"><a href={href(i)}>{i.title}</a>{#if !i.monitored} <span class="badge">not monitored</span>{/if}</td>
              <td data-label="Year">{i.year || ''}</td>
              <td data-label="Status">{i.status}</td>
              <td data-label={type === 'sonarr' ? 'Episodes' : 'File'}><span class:warn={i.missing}>{i.info}</span></td>
              <td data-label="Profile">{profileName.get(i.profileId) ?? ''}</td>
              <td data-label="Tags">{i.tagIds.map((t) => tagName.get(t) ?? t).join(', ')}</td>
              <td data-label="Size">{i.size ? size(i.size) : ''}</td>
              <td data-label="Added">{i.added ? when(i.added) : ''}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    max-width: 1300px;
  }

  .bar {
    margin-bottom: 0;
  }

  .switch {
    display: flex;
    gap: var(--s1);
    margin-left: auto;
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
  }

  .filters .input {
    width: auto;
  }

  .filters .search {
    flex: 1 1 200px;
    min-width: 160px;
  }

  .sort {
    display: flex;
    gap: var(--s1);
  }

  .check {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: var(--tap);
  }

  .check input {
    width: 18px;
    height: 18px;
    accent-color: var(--acc);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
    gap: var(--s4) var(--s3);
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    min-width: 0;
    color: var(--txt);
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .small {
    font-size: var(--fs-s);
  }

  .thumb {
    width: 52px;
  }

  .warn {
    color: var(--warn);
  }

  @media (max-width: 768px) {
    .filters .input {
      flex: 1 1 130px;
    }

    .switch {
      width: 100%;
      margin-left: 0;
    }

    .grid {
      grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    }

    .thumb {
      width: auto;
    }
  }
</style>
