<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import { untrack } from 'svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Notice from './Notice.svelte';
  import { stateText } from '../lib/facts.ts';
  import { addCall, addUrls, availabilities, monitorLabel, monitorOptions, movieMonitors, newItems, seriesTypes, tagCall, tagLabel, type AddForm, type Folder, type Result } from '../lib/add.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { isAnime, type Choice } from '../lib/mediasearch.ts';
  import type { Named, Tag } from '../lib/library.ts';
  import { detailHref } from '../lib/router.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { open = $bindable(false), instance, result, choices, onchoice }: { open?: boolean; instance: Instance; result: Result | null; choices?: Choice[]; onchoice?: (c: Choice) => void } = $props();
  let type = $derived(instance.type as ArrType);
  const urls = $derived(addUrls(type, instance.id));
  let folders = $state<Folder[]>([]);
  let profiles = $state<Named[]>([]);
  let tags = $state<Tag[]>([]);
  let loadedFor = $state('');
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
    void load(instance.id);
  });

  $effect(() => {
    if (!open || !choices) return;
    form.search = true;
    form.seriesType = isAnime(choices[0].result.raw) ? 'anime' : 'standard';
  });

  async function load(id: string) {
    if (untrack(() => loadedFor) !== id) {
      folders = [];
      profiles = [];
      tags = [];
      form.rootFolder = '';
      form.profile = 0;
    }
    try {
      const [f, p, t] = await Promise.all([request<Folder[]>('GET', urls.rootFolders), request<Named[]>('GET', urls.profiles), request<Tag[]>('GET', urls.tags)]);
      if (instance.id !== id) return;
      loadedFor = id;
      folders = f;
      profiles = p;
      tags = t;
      form.rootFolder ||= f[0]?.path ?? '';
      form.profile ||= p[0]?.id ?? 0;
    } catch (e) {
      if (instance.id === id) setupError = messageOf(e);
    }
  }

  const toggleTag = (id: number) => (form.tags = form.tags.includes(id) ? form.tags.filter((x) => x !== id) : [...form.tags, id]);

  async function createTag() {
    tagError = '';
    const label = tagLabel(newTag);
    if (!label) {
      tagError = t('add.tagRule');
      return;
    }
    try {
      const call = tagCall(instance.id, label);
      const created = await request<Tag>(call.method, call.path, call.body);
      tags = [...tags.filter((x) => x.id !== created.id), created];
      form.tags = [...form.tags.filter((x) => x !== created.id), created.id];
      newTag = '';
    } catch (e) {
      tagError = messageOf(e);
    }
  }

  async function add() {
    if (!folders.length) throw new Error(t('add.noRootFolder'));
    const call = addCall(type, instance.id, result!, form);
    const created = await request<{ id: number }>(call.method, call.path, call.body);
    location.hash = detailHref(instance.id, created.id);
  }
</script>

<ConfirmDialog bind:open title={t('add.titleOf', { title: result?.title ?? '' })} label={type === 'sonarr' ? t('add.series') : t('add.movie')} onconfirm={add}>
  {#if choices && choices.length > 1}
    <label class="field">
      <span>{t('media.instance')}</span>
      <select class="input" value={instance.id} onchange={(e) => onchoice?.(choices.find((c) => c.instance.id === e.currentTarget.value)!)}>
        {#each choices as c (c.instance.id)}<option value={c.instance.id}>{c.instance.name}</option>{/each}
      </select>
    </label>
  {/if}
  {#if setupError}<Notice>{t('add.setupFailed', { error: setupError })}</Notice>{/if}
  {#if !setupError && loadedFor === instance.id && folders.length === 0}<Notice kind="info">{t('add.noRootFolderHint')}</Notice>{/if}
  <label class="field">
    <span>{t('add.rootFolder')}</span>
    <select class="input" bind:value={form.rootFolder}>
      {#each folders as f (f.id)}<option value={f.path}>{f.path}</option>{/each}
    </select>
  </label>
  <label class="field">
    <span>{t('add.monitor')}</span>
    {#if type === 'sonarr'}
      <select class="input" bind:value={form.monitor}>
        {#each monitorOptions as m (m)}<option value={m}>{monitorLabel(m)}</option>{/each}
      </select>
    {:else}
      <select class="input" bind:value={form.movieMonitor}>
        {#each movieMonitors as m (m)}<option value={m}>{monitorLabel(m)}</option>{/each}
      </select>
    {/if}
  </label>
  {#if type === 'sonarr'}
    <label class="field">
      <span>{t('lib.col.monitorNew')}</span>
      <select class="input" bind:value={form.monitorNewItems}>
        {#each newItems as m (m)}<option value={m}>{stateText(m)}</option>{/each}
      </select>
    </label>
  {:else}
    <label class="field">
      <span>{t('lib.col.minAvailability')}</span>
      <select class="input" bind:value={form.availability}>
        {#each availabilities as a (a)}<option value={a}>{stateText(a)}</option>{/each}
      </select>
    </label>
  {/if}
  <label class="field">
    <span>{t('lib.col.profile')}</span>
    <select class="input" bind:value={form.profile}>
      {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
    </select>
  </label>
  {#if type === 'sonarr'}
    <label class="field">
      <span>{t('lib.col.type')}</span>
      <select class="input" bind:value={form.seriesType}>
        {#each seriesTypes as s (s)}<option value={s}>{stateText(s)}</option>{/each}
      </select>
    </label>
    <label class="check"><input type="checkbox" bind:checked={form.seasonFolder} />{t('add.seasonFolders')}</label>
  {/if}
  <div class="field" role="group" aria-label={t('lib.col.tags')}>
    <span>{t('lib.col.tags')}</span>
    <div class="tags">
      {#each tags as tag (tag.id)}
        <label class="check"><input type="checkbox" checked={form.tags.includes(tag.id)} onchange={() => toggleTag(tag.id)} />{tag.label}</label>
      {/each}
    </div>
    <div class="newtag">
      <input class="input" type="text" placeholder={t('add.newTag')} aria-label={t('add.newTag')} bind:value={newTag} onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), void createTag())} />
      <button class="btn small" type="button" disabled={!newTag.trim()} onclick={createTag}>{t('add.addTag')}</button>
    </div>
    {#if tagError}<span class="dim">{tagError}</span>{/if}
  </div>
  <label class="check"><input type="checkbox" bind:checked={form.search} />{type === 'sonarr' ? t('add.searchMissingEpisodes') : t('add.searchMissingMovie')}</label>
  {#if type === 'sonarr'}
    <label class="check"><input type="checkbox" bind:checked={form.searchCutoff} />{t('add.searchCutoff')}</label>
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
