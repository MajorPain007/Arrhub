<script lang="ts">
  import { untrack } from 'svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { segmentsOf } from '../lib/menu.ts';

  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { addCall, addUrls, availabilities, lookupResults, monitorOptions, seriesTypes, type AddForm, type Folder, type Result } from '../lib/add.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import type { Named, Tag } from '../lib/library.ts';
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
  let folders = $state<Folder[] | null>(null);
  let profiles = $state<Named[]>([]);
  let tags = $state<Tag[]>([]);
  let setupError = $state('');
  let picked = $state<Result | null>(null);
  let open = $state(false);
  let form = $state<AddForm>({ rootFolder: '', profile: 0, seriesType: 'standard', seasonFolder: true, monitor: 'all', availability: 'announced', tags: [], search: false });
  let latest = 0;

  const detail = (r: Result) => hrefFor({ page: 'app', id: instance.id, area: 'library', item: r.id });

  async function loadSetup() {
    try {
      const [f, p, t] = await Promise.all([request<Folder[]>('GET', urls.rootFolders), request<Named[]>('GET', urls.profiles), request<Tag[]>('GET', urls.tags)]);
      folders = f;
      profiles = p;
      tags = t;
      setupError = '';
    } catch (e) {
      setupError = messageOf(e);
    }
  }

  $effect(() => {
    void loadSetup();
  });

  $effect(() => {
    if (initial) untrack(() => void lookup());
  });

  async function lookup(e?: Event) {
    e?.preventDefault();
    const q = term.trim();
    if (!q) return;
    const mine = ++latest;
    searching = true;
    searchError = '';
    try {
      const raw = await request<Record<string, unknown>[]>('GET', urls.lookup + encodeURIComponent(q));
      if (mine === latest) results = lookupResults(type, raw);
    } catch (err) {
      if (mine === latest) {
        results = null;
        searchError = messageOf(err);
      }
    } finally {
      if (mine === latest) searching = false;
    }
  }

  function choose(r: Result) {
    picked = r;
    form = { ...form, rootFolder: form.rootFolder || folders?.[0]?.path || '', profile: form.profile || profiles[0]?.id || 0, tags: [] };
    open = true;
  }

  function toggleTag(id: number) {
    form.tags = form.tags.includes(id) ? form.tags.filter((t) => t !== id) : [...form.tags, id];
  }

  async function add() {
    const call = addCall(type, instance.id, picked!, form);
    const created = await request<{ id: number }>(call.method, call.path, call.body);
    location.hash = hrefFor({ page: 'app', id: instance.id, area: 'library', item: created.id });
  }
  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));
</script>

<Toolbar label="Library" {segments} />

<div class="page">
  <form class="searchbar" onsubmit={lookup}>
    <input class="input" type="search" placeholder="Search for a {noun} to add" aria-label="Search for a {noun} to add" bind:value={term} />
    <button class="btn primary" type="submit" disabled={searching || !term.trim()}><Icon name="search" size={16} />Search</button>
  </form>

  {#if setupError}
    <Notice>The instance settings could not be loaded: {setupError}</Notice>
  {:else if folders && folders.length === 0}
    <Notice kind="info">Add a root folder in Settings first.</Notice>
  {/if}

  {#if searchError}<Notice>The search failed: {searchError}</Notice>{/if}
  {#if searching}<Skeleton rows={3} label="Searching…" />{/if}

  {#if results && !searching}
    {#if results.length === 0}
      <p class="dim">No results</p>
    {:else}
      <ul class="results">
        {#each results as r (r.key)}
          <li class="result">
            <Poster title={r.title} width="56px" />
            <div class="text">
              <strong>{r.title}</strong> <span class="dim">{r.year || ''}</span>
              {#if r.overview}<p class="dim overview">{r.overview}</p>{/if}
            </div>
            {#if r.id}
              <a class="btn small" href={detail(r)}>Already added</a>
            {:else}
              <button class="btn small primary" disabled={!folders?.length || !profiles.length} onclick={() => choose(r)}><Icon name="plus" size={16} />Add</button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</div>

<ConfirmDialog bind:open title="Add {picked?.title ?? ''}" label="Add {noun}" onconfirm={add}>
  <label class="field">
    <span>Root folder</span>
    <select class="input" bind:value={form.rootFolder}>
      {#each folders ?? [] as f (f.id)}<option value={f.path}>{f.path}</option>{/each}
    </select>
  </label>
  <label class="field">
    <span>Quality profile</span>
    <select class="input" bind:value={form.profile}>
      {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
    </select>
  </label>
  {#if type === 'sonarr'}
    <label class="field">
      <span>Series type</span>
      <select class="input" bind:value={form.seriesType}>
        {#each seriesTypes as s (s)}<option value={s}>{s}</option>{/each}
      </select>
    </label>
    <label class="field">
      <span>Monitor</span>
      <select class="input" bind:value={form.monitor}>
        {#each monitorOptions as m (m)}<option value={m}>{m}</option>{/each}
      </select>
    </label>
    <label class="check"><input type="checkbox" bind:checked={form.seasonFolder} />Season folders</label>
  {:else}
    <label class="field">
      <span>Minimum availability</span>
      <select class="input" bind:value={form.availability}>
        {#each availabilities as a (a)}<option value={a}>{a}</option>{/each}
      </select>
    </label>
  {/if}
  {#if tags.length}
    <div class="field" role="group" aria-label="Tags">
      <span>Tags</span>
      <div class="tags">
        {#each tags as t (t.id)}
          <label class="check"><input type="checkbox" checked={form.tags.includes(t.id)} onchange={() => toggleTag(t.id)} />{t.label}</label>
        {/each}
      </div>
    </div>
  {/if}
  <label class="check"><input type="checkbox" bind:checked={form.search} />Start search after adding</label>
</ConfirmDialog>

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

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1) var(--s3);
  }
</style>
