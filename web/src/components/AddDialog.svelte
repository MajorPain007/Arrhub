<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Notice from './Notice.svelte';
  import { addCall, addUrls, availabilities, monitorOptions, movieMonitors, newItems, seriesTypes, tagCall, tagLabel, type AddForm, type Folder, type Result } from '../lib/add.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import type { Named, Tag } from '../lib/library.ts';
  import { hrefFor } from '../lib/router.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { open = $bindable(false), instance, result }: { open?: boolean; instance: Instance; result: Result | null } = $props();
  let type = $derived(instance.type as ArrType);
  const urls = $derived(addUrls(type, instance.id));
  let folders = $state<Folder[]>([]);
  let profiles = $state<Named[]>([]);
  let tags = $state<Tag[]>([]);
  let setupError = $state('');
  let newTag = $state('');
  let tagError = $state('');
  let form = $state<AddForm>({
    rootFolder: '',
    profile: 0,
    seriesType: 'standard',
    seasonFolder: true,
    monitor: 'all',
    monitorNewItems: 'all',
    movieMonitor: 'movieOnly',
    availability: 'announced',
    tags: [],
    search: false,
    searchCutoff: false,
  });

  $effect(() => {
    if (!open) return;
    setupError = '';
    newTag = '';
    tagError = '';
    form.tags = [];
    void load();
  });

  async function load() {
    try {
      const [f, p, t] = await Promise.all([request<Folder[]>('GET', urls.rootFolders), request<Named[]>('GET', urls.profiles), request<Tag[]>('GET', urls.tags)]);
      folders = f;
      profiles = p;
      tags = t;
      form.rootFolder ||= f[0]?.path ?? '';
      form.profile ||= p[0]?.id ?? 0;
    } catch (e) {
      setupError = messageOf(e);
    }
  }

  const toggleTag = (id: number) => (form.tags = form.tags.includes(id) ? form.tags.filter((t) => t !== id) : [...form.tags, id]);

  async function createTag() {
    tagError = '';
    const label = tagLabel(newTag);
    if (!label) {
      tagError = 'A tag may contain letters, numbers and hyphens';
      return;
    }
    try {
      const call = tagCall(instance.id, label);
      const created = await request<Tag>(call.method, call.path, call.body);
      tags = [...tags.filter((t) => t.id !== created.id), created];
      form.tags = [...form.tags.filter((t) => t !== created.id), created.id];
      newTag = '';
    } catch (e) {
      tagError = messageOf(e);
    }
  }

  async function add() {
    if (!folders.length) throw new Error('Add a root folder in Settings first');
    const call = addCall(type, instance.id, result!, form);
    const created = await request<{ id: number }>(call.method, call.path, call.body);
    location.hash = hrefFor({ page: 'app', id: instance.id, area: 'library', item: created.id });
  }
</script>

<ConfirmDialog bind:open title="Add {result?.title ?? ''}" label="Add {type === 'sonarr' ? 'series' : 'movie'}" onconfirm={add}>
  {#if setupError}<Notice>The instance settings could not be loaded: {setupError}</Notice>{/if}
  {#if !setupError && folders.length === 0}<Notice kind="info">Add a root folder in Settings first.</Notice>{/if}
  <label class="field">
    <span>Root folder</span>
    <select class="input" bind:value={form.rootFolder}>
      {#each folders as f (f.id)}<option value={f.path}>{f.path}</option>{/each}
    </select>
  </label>
  <label class="field">
    <span>Monitor</span>
    {#if type === 'sonarr'}
      <select class="input" bind:value={form.monitor}>
        {#each monitorOptions as m (m)}<option value={m}>{m}</option>{/each}
      </select>
    {:else}
      <select class="input" bind:value={form.movieMonitor}>
        {#each movieMonitors as m (m)}<option value={m}>{m}</option>{/each}
      </select>
    {/if}
  </label>
  {#if type === 'sonarr'}
    <label class="field">
      <span>Monitor new seasons</span>
      <select class="input" bind:value={form.monitorNewItems}>
        {#each newItems as m (m)}<option value={m}>{m}</option>{/each}
      </select>
    </label>
  {:else}
    <label class="field">
      <span>Minimum availability</span>
      <select class="input" bind:value={form.availability}>
        {#each availabilities as a (a)}<option value={a}>{a}</option>{/each}
      </select>
    </label>
  {/if}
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
    <label class="check"><input type="checkbox" bind:checked={form.seasonFolder} />Season folders</label>
  {/if}
  <div class="field" role="group" aria-label="Tags">
    <span>Tags</span>
    <div class="tags">
      {#each tags as t (t.id)}
        <label class="check"><input type="checkbox" checked={form.tags.includes(t.id)} onchange={() => toggleTag(t.id)} />{t.label}</label>
      {/each}
    </div>
    <div class="newtag">
      <input class="input" type="text" placeholder="New tag" aria-label="New tag" bind:value={newTag} onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), void createTag())} />
      <button class="btn small" type="button" disabled={!newTag.trim()} onclick={createTag}>Add tag</button>
    </div>
    {#if tagError}<span class="dim">{tagError}</span>{/if}
  </div>
  <label class="check"><input type="checkbox" bind:checked={form.search} />Start search for {type === 'sonarr' ? 'missing episodes' : 'missing movie'}</label>
  {#if type === 'sonarr'}
    <label class="check"><input type="checkbox" bind:checked={form.searchCutoff} />Start search for cutoff unmet episodes</label>
  {/if}
</ConfirmDialog>

<style>
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1) var(--s3);
  }

  .newtag {
    display: flex;
    gap: var(--s2);
    margin-top: var(--s2);
  }
</style>
