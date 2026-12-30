<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import { untrack } from 'svelte';
  import AppLink from './AppLink.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Explain from './Explain.svelte';
  import Notice from './Notice.svelte';
  import Poster from './Poster.svelte';
  import { stateText } from '../lib/facts.ts';
  import { addCall, addUrls, availabilities, monitorLabel, monitorOptions, movieMonitors, seriesTypes, typeLabel, type AddForm, type Folder, type Result } from '../lib/add.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { folderPath } from '../lib/detail.ts';
  import type { Instance } from '../lib/instances.ts';
  import { isAnime, type Choice } from '../lib/mediasearch.ts';
  import type { Named, Tag } from '../lib/library.ts';
  import { detailHref } from '../lib/router.ts';
  import { read, write } from '../lib/pick.ts';
  import type { ArrType } from '../lib/wanted.ts';
  import { apiBase } from '../lib/system.ts';
  import TagInput from './TagInput.svelte';

  let { open = $bindable(false), instance, result, choices, onchoice }: { open?: boolean; instance: Instance; result: Result | null; choices?: Choice[]; onchoice?: (c: Choice) => void } = $props();
  let type = $derived(instance.type as ArrType);
  const urls = $derived(addUrls(type, instance.id));
  let anime = $derived(!!result && isAnime(result.raw));
  let folder = $derived(String(result?.raw.folder ?? ''));
  let heading = $derived(result ? (result.year && !result.title.includes(String(result.year)) ? `${result.title} (${result.year})` : result.title) : '');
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
    untrack(restore);
    void load(instance.id);
  });

  $effect(() => {
    if (!open || !choices) return;
    form.search = true;
  });

  function restore() {
    form = { ...form, ...stored() };
    if (anime) form.seriesType = 'anime';
  }

  function stored(): Partial<AddForm> {
    try {
      return JSON.parse(read(`arrhub.add.${instance.id}`) ?? '{}');
    } catch {
      return {};
    }
  }

  async function load(id: string) {
    if (untrack(() => loadedFor) !== id) {
      folders = [];
      profiles = [];
      tags = [];
    }
    try {
      const [f, p, t] = await Promise.all([request<Folder[]>('GET', urls.rootFolders), request<Named[]>('GET', urls.profiles), request<Tag[]>('GET', urls.tags)]);
      if (instance.id !== id) return;
      loadedFor = id;
      folders = f;
      profiles = p;
      tags = t;
      if (!f.some((x) => x.path === form.rootFolder)) form.rootFolder = f[0]?.path ?? '';
      if (!p.some((x) => x.id === form.profile)) form.profile = p[0]?.id ?? 0;
      form.tags = form.tags.filter((id) => t.some((x) => x.id === id));
    } catch (e) {
      if (instance.id === id) setupError = messageOf(e);
    }
  }

  async function add() {
    if (!folders.length) throw new Error(t('add.noRootFolder'));
    const call = addCall(type, instance.id, result!, form);
    const created = await request<{ id: number }>(call.method, call.path, call.body);
    const { search, ...kept } = form;
    write(`arrhub.add.${instance.id}`, { ...kept, ...(choices ? {} : { search }), ...(anime ? { seriesType: stored().seriesType ?? 'standard' } : {}) });
    location.hash = detailHref(instance.id, created.id);
  }
</script>

<ConfirmDialog bind:open title={heading} label={type === 'sonarr' ? t('add.titleOf', { title: result?.title ?? '' }) : t('add.movie')} cancel="" wide left={searches} onconfirm={add}>
  <div class="about">
    <div class="cover"><Poster src={result?.poster} title={result?.title} /></div>
    <div class="info">
      {#if result?.overview}<p class="overview">{result.overview}</p>{/if}
  {#if choices && choices.length > 1}
    <label class="field">
      <span>{t('logs.instance')}</span>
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
      {#each folders as f (f.id)}<option value={f.path}>{folder ? folderPath(f.path, folder) : f.path}</option>{/each}
    </select>
    {#if folder}<small class="dim">{t('add.subfolder', { folder })}</small>{/if}
  </label>
  <div class="field">
    <span><label for="add-monitor">{t('add.monitor')}</label>{#if type === 'sonarr'} <Explain topic="monitor" />{/if}</span>
    {#if type === 'sonarr'}
      <select id="add-monitor" class="input" bind:value={form.monitor}>
        {#each monitorOptions as m (m)}<option value={m}>{monitorLabel(m)}</option>{/each}
      </select>
    {:else}
      <select id="add-monitor" class="input" bind:value={form.movieMonitor}>
        {#each movieMonitors as m (m)}<option value={m}>{monitorLabel(m)}</option>{/each}
      </select>
    {/if}
  </div>
  {#if type === 'radarr'}
    <div class="field">
      <span><label for="add-availability">{t('lib.col.minAvailability')}</label> <Explain topic="availability" /></span>
      <select id="add-availability" class="input" bind:value={form.availability}>
        {#each availabilities as a (a)}<option value={a}>{stateText(a)}</option>{/each}
      </select>
      <small><AppLink href="https://wiki.servarr.com/radarr/faq#what-is-minimum-availability" text={t('schema.moreInfo')} /></small>
    </div>
  {/if}
  <label class="field">
    <span>{t('lib.col.profile')}</span>
    <select class="input" bind:value={form.profile}>
      {#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
    </select>
  </label>
  {#if type === 'sonarr'}
    <div class="field">
      <span><label for="add-type">{t('lib.col.type')}</label> <Explain topic="seriesType" /></span>
      <select id="add-type" class="input" bind:value={form.seriesType}>
        {#each seriesTypes as s (s)}<option value={s}>{typeLabel(s)}</option>{/each}
      </select>
      <small class="dim">{t('add.typeHelp')}</small>
    </div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={form.seasonFolder} />{t('add.seasonFolders')}</label></div>
  {/if}
  <div class="field"><span>{t('lib.col.tags')}</span><TagInput base={apiBase(instance.id, type)} bind:tags bind:value={form.tags} /></div>
    </div>
  </div>
</ConfirmDialog>

{#snippet searches()}
  <label class="check"><input type="checkbox" bind:checked={form.search} />{type === 'sonarr' ? t('add.searchMissingEpisodes') : t('add.searchMissingMovie')}</label>
  {#if type === 'sonarr'}
    <label class="check"><input type="checkbox" bind:checked={form.searchCutoff} />{t('add.searchCutoff')}</label>
  {/if}
{/snippet}

<style>
  .about {
    display: flex;
    gap: 20px;
  }

  .cover {
    flex: 0 0 170px;
  }

  .info {
    flex: 1;
    min-width: 0;
  }

  .overview {
    margin: 0 0 30px;
  }

  @media (max-width: 768px) {
    .cover {
      display: none;
    }
  }
</style>
