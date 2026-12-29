<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import AddDialog from '../components/AddDialog.svelte';
  import Empty from '../components/Empty.svelte';
  import Menu from '../components/Menu.svelte';
  import Notice from '../components/Notice.svelte';
  import ResultList from '../components/ResultList.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { posterUrl } from '../lib/activity.ts';
  import { lookupResults, type Result } from '../lib/add.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { discoverFilters, discoverRaw, discoverState, discoverUrl, type DiscoverFilter } from '../lib/discover.ts';
  import type { Instance } from '../lib/instances.ts';
  import { libraryByTmdb } from '../lib/collections.ts';
  import { detailHref } from '../lib/router.ts';

  let { instance }: { instance: Instance } = $props();
  let raw = $state<Record<string, unknown>[] | null>(null);
  let ids = $state(new Map<number, number>());
  let error = $state('');
  let filter = $state<DiscoverFilter>('all');
  let picked = $state<Result | null>(null);
  let open = $state(false);

  let shown = $derived(discoverRaw(raw ?? [], filter));
  let results = $derived(
    lookupResults('radarr', shown, instance.id).map((r) => {
      const id = ids.get(Number(r.key));
      return id ? { ...r, poster: posterUrl({ instance: instance.id, movieId: id }) } : r;
    }),
  );
  const states = $derived(new Map(shown.map((r) => [String(r.tmdbId), discoverState(r)])));

  function load() {
    const base = `/api/i/${encodeURIComponent(instance.id)}/api/v3`;
    Promise.all([request<Record<string, unknown>[]>('GET', discoverUrl(instance.id)), request<{ id: number; tmdbId: number }[]>('GET', `${base}/movie`)])
      .then(([found, library]) => {
        raw = found;
        ids = libraryByTmdb(library);
        error = '';
      })
      .catch((e) => (error = messageOf(e)));
  }

  $effect(load);

  function status(r: Result) {
    const state = states.get(r.key);
    if (state === 'added') {
      const id = ids.get(Number(r.key));
      return id ? { label: t('add.inLibrary'), href: detailHref(instance.id, id) } : { label: t('add.inLibrary') };
    }
    return state === 'excluded' ? { label: t('discover.excluded') } : null;
  }

  function choose(r: Result) {
    picked = r;
    open = true;
  }
</script>

<Toolbar label={t('menu.discover')} actions={[{ label: t('discover.refresh'), icon: 'refresh', onclick: load }]}>
  <Menu label={t('wanted.filter')} icon="filter" iconly>
    {#each discoverFilters as f (f.key)}
      <button class="btn" class:primary={filter === f.key} aria-pressed={filter === f.key} onclick={() => (filter = f.key)}>{f.label}</button>
    {/each}
  </Menu>
</Toolbar>

<div class="page">
  {#if error}<Notice>{t('discover.failed', { error })}</Notice>{/if}
  {#if raw === null && !error}<Skeleton rows={3} label={t('discover.loading')} />{/if}
  {#if raw && results.length === 0}<Empty icon="inbox" text={t('discover.empty')} />{/if}
  {#if results.length > 0}<ResultList {results} type="radarr" {status} onadd={choose} />{/if}
</div>

<AddDialog bind:open {instance} result={picked} />

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    max-width: 900px;
  }
</style>
