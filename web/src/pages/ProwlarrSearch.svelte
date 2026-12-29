<script lang="ts">
  import Dialog from '../components/Dialog.svelte';
  import Empty from '../components/Empty.svelte';
  import Menu from '../components/Menu.svelte';
  import Notice from '../components/Notice.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { sizeText } from '../lib/format.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { downloadPath, filterHits, grabCall, grabEach, hitRows, searchPath, searchTypes, sortHits, type Category, type Hit, type HitRecord, type HitSort } from '../lib/prowlarrsearch.ts';
  import { rowStep } from '../lib/releases.ts';
  import { saveFile } from '../lib/save.ts';
  import { apiBase } from '../lib/system.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance }: { instance: Instance } = $props();
  let api = $derived(apiBase(instance.id, instance.type));

  let query = $state('');
  let type = $state('search');
  let indexerIds = $state<number[]>([]);
  let categoryIds = $state<number[]>([]);
  let indexers = $state<{ id: number; name: string; enable: boolean }[]>([]);
  let categories = $state<Category[]>([]);
  let loadError = $state('');
  let chooseOpen = $state(false);

  let rows = $state<Hit[] | null>(null);
  let error = $state('');
  let busy = $state(false);
  let filter = $state('');
  let sortKey = $state<HitSort>('age');
  let direction = $state<'asc' | 'desc'>('asc');
  let picked = $state<string[]>([]);
  let results = $state<Record<string, string>>({});
  let working = $state<string[]>([]);

  let limit = $state(rowStep);
  let shown = $derived(rows ? sortHits(filterHits(rows, filter), sortKey, direction) : []);

  $effect(() => {
    void [rows, filter, sortKey, direction];
    limit = rowStep;
  });
  const sorts: { key: HitSort; label: () => string }[] = [
    { key: 'age', label: () => t('release.col.age') },
    { key: 'title', label: () => t('release.col.title') },
    { key: 'indexer', label: () => t('release.col.indexer') },
    { key: 'size', label: () => t('release.col.size') },
    { key: 'category', label: () => t('psearch.col.category') },
    { key: 'peers', label: () => t('release.col.peers') },
    { key: 'grabs', label: () => t('psearch.col.grabs') },
  ];

  async function loadChoices() {
    try {
      [indexers, categories] = await Promise.all([request<typeof indexers>('GET', `${api}/indexer`), request<Category[]>('GET', `${api}/indexer/categories`)]);
    } catch (e) {
      loadError = messageOf(e);
    }
  }

  loadChoices();

  async function search(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      rows = hitRows(await request<HitRecord[]>('GET', searchPath(api, { query, type, indexerIds, categories: categoryIds })));
      picked = [];
      results = {};
    } catch (err) {
      error = messageOf(err);
    } finally {
      busy = false;
    }
  }

  async function grab(guids: string[]) {
    working = [...working, ...guids];
    const hits = new Map((rows ?? []).filter((r) => guids.includes(r.guid)).map((r) => [r.guid, r]));
    const done = await grabEach(guids, async (g) => {
      try {
        const c = grabCall(api, hits.get(g)!);
        await request(c.method, c.path, c.body);
      } finally {
        working = working.filter((x) => x !== g);
      }
    });
    results = { ...results, ...done };
    picked = picked.filter((g) => done[g] !== '');
    if (guids.length > 1) toast(t('psearch.grabbedMany', { ok: Object.values(done).filter((m) => m === '').length, count: guids.length }));
  }

  async function download(hit: Hit) {
    const path = downloadPath(instance.id, hit);
    if (!path) {
      results = { ...results, [hit.guid]: t('psearch.noDownload') };
      return;
    }
    try {
      await saveFile(path, hit.fileName);
    } catch (e) {
      results = { ...results, [hit.guid]: e instanceof ApiError && e.status === 0 ? t('psearch.redirected') : messageOf(e) };
    }
  }

  const toggle = (list: number[], id: number, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));
</script>

<Toolbar label={t('menu.search')}>
  <Menu label={t('library.sort')} icon="sort" iconly>
    {#each sorts as s (s.key)}
      <button type="button" class="btn" class:primary={sortKey === s.key} aria-pressed={sortKey === s.key} onclick={() => (sortKey = s.key)}>{s.label()}</button>
    {/each}
    <button type="button" class="btn" onclick={() => (direction = direction === 'asc' ? 'desc' : 'asc')}>{direction === 'asc' ? t('release.ascending') : t('release.descending')}</button>
  </Menu>
  <Menu label={t('wanted.filter')} icon="filter" iconly>
    <input class="input" type="search" placeholder={t('psearch.filter')} aria-label={t('psearch.filter')} bind:value={filter} />
  </Menu>
</Toolbar>

<div class="results">
{#if loadError}<Notice>{t('psearch.loadFailed', { error: loadError })}</Notice>{/if}

{#if error}
  <Notice>{t('psearch.failed', { error })}</Notice>
{:else if busy && !rows}
  <Skeleton rows={4} label={t('psearch.running')} />
{:else if !rows}
  <p class="dim">{t('psearch.start')}</p>
{:else if rows.length === 0}
  <Empty icon="inbox" text={t('psearch.none')} />
{:else}
  <p class="dim">{t('psearch.count', { n: shown.length, count: rows.length })}</p>
  {#if picked.length}
    <div class="bar picked">
      <span>{t('act.selected', { count: picked.length })}</span>
      <button type="button" class="btn small primary" disabled={working.length > 0} onclick={() => grab([...picked])}>{t('psearch.grabSelected')}</button>
      <button type="button" class="btn small" onclick={() => (picked = [])}>{t('psearch.clear')}</button>
    </div>
  {/if}
  <table class="list">
    <thead>
      <tr>
        <th class="check-col"><span class="sr">{t('arr.select')}</span></th>
        <th>{t('release.col.indexer')}</th>
        <th>{t('release.col.title')}</th>
        <th>{t('release.col.size')}</th>
        <th>{t('release.col.age')}</th>
        <th>{t('psearch.col.category')}</th>
        <th>{t('release.col.peers')}</th>
        <th>{t('psearch.col.grabs')}</th>
        <th class="end"><span class="sr">{t('arr.actions')}</span></th>
      </tr>
    </thead>
    <tbody>
      {#each shown.slice(0, limit) as hit (hit.guid)}
        <tr>
          <td class="check-col"><input type="checkbox" aria-label={t('arr.selectName', { name: hit.title })} checked={picked.includes(hit.guid)} onchange={(e) => (picked = e.currentTarget.checked ? [...picked, hit.guid] : picked.filter((g) => g !== hit.guid))} /></td>
          <td data-label={t('release.col.indexer')}>{hit.indexer}</td>
          <td data-label={t('release.col.title')} class="title">
            {hit.title}
            {#if results[hit.guid] === ''}<span class="badge ok">{t('psearch.grabbed')}</span>{:else if results[hit.guid]}<small class="error">{results[hit.guid]}</small>{/if}
          </td>
          <td data-label={t('release.col.size')}>{sizeText(hit.size)}</td>
          <td data-label={t('release.col.age')}>{hit.age}</td>
          <td data-label={t('psearch.col.category')}>{hit.category || '–'}</td>
          <td data-label={t('release.col.peers')}>{hit.peers || '–'}</td>
          <td data-label={t('psearch.col.grabs')}>{hit.grabs}</td>
          <td class="end">
            <button type="button" class="btn small primary" disabled={working.includes(hit.guid)} aria-label={t('psearch.grabOne', { title: hit.title })} onclick={() => grab([hit.guid])}>{t('psearch.grab')}</button>
            <button type="button" class="btn small" aria-label={t('psearch.downloadOne', { title: hit.title })} onclick={() => download(hit)}>{t('release.download')}</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
  {#if shown.length > limit}<button type="button" class="btn more" onclick={() => (limit += rowStep)}>{t('release.more', { count: Math.min(rowStep, shown.length - limit) })}</button>{/if}
{/if}
</div>

<form class="query" onsubmit={search}>
  <label class="field grow"><span>{t('psearch.query')}</span><input class="input" type="search" bind:value={query} enterkeyhint="search" /></label>
  <label class="field">
    <span>{t('psearch.searchType')}</span>
    <select class="input" bind:value={type}>{#each searchTypes() as s (s.value)}<option value={s.value}>{s.name}</option>{/each}</select>
  </label>
  <div class="field">
    <span>{t('psearch.choose')}</span>
    <button type="button" class="btn" onclick={() => (chooseOpen = true)}>
      {indexerIds.length ? t('psearch.someIndexers', { count: indexerIds.length }) : t('psearch.allIndexers')} · {categoryIds.length ? t('psearch.someCategories', { count: categoryIds.length }) : t('psearch.allCategories')}
    </button>
  </div>
  <button class="btn primary" disabled={busy}>{busy ? t('psearch.running') : t('psearch.run')}</button>
</form>

<Dialog bind:open={chooseOpen} title={t('psearch.choose')} wide>
  <fieldset>
    <legend>{t('psearch.indexers')}</legend>
    <div class="choices">
      {#each indexers.filter((i) => i.enable) as i (i.id)}
        <label class="check"><input type="checkbox" checked={indexerIds.includes(i.id)} onchange={(e) => (indexerIds = toggle(indexerIds, i.id, e.currentTarget.checked))} /> {i.name}</label>
      {/each}
    </div>
  </fieldset>
  <fieldset>
    <legend>{t('psearch.categories')}</legend>
    <div class="choices">
      {#each categories as c (c.id)}
        <div>
          <label class="check"><input type="checkbox" checked={categoryIds.includes(c.id)} onchange={(e) => (categoryIds = toggle(categoryIds, c.id, e.currentTarget.checked))} /> <strong>{c.name}</strong></label>
          {#each c.subCategories ?? [] as s (s.id)}
            <label class="check sub"><input type="checkbox" checked={categoryIds.includes(s.id)} onchange={(e) => (categoryIds = toggle(categoryIds, s.id, e.currentTarget.checked))} /> {s.name}</label>
          {/each}
        </div>
      {/each}
    </div>
  </fieldset>
  <div class="actions"><button type="button" class="btn primary" onclick={() => (chooseOpen = false)}>{t('common.close')}</button></div>
</Dialog>

<style>
  .more {
    margin-top: var(--s3);
  }

  .results {
    min-height: calc(100dvh - var(--top) - 130px);
  }

  .query {
    position: sticky;
    bottom: 0;
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--s2) var(--s4);
    margin: var(--s4) calc(var(--pad) * -1) calc((var(--pad) + var(--safe-bottom)) * -1);
    padding: var(--s3) var(--pad) calc(var(--s3) + var(--safe-bottom));
    background: var(--glass-bar);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
  }

  .query .field {
    margin: 0;
  }

  .grow {
    flex: 1 1 14rem;
  }

  .bar {
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .title {
    overflow-wrap: anywhere;
  }

  .check-col {
    width: 2rem;
  }

  .error {
    display: block;
    color: var(--err);
  }

  fieldset {
    margin: 0 0 var(--s3);
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: var(--s2);
    font-weight: 600;
  }

  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: var(--s1) var(--s3);
  }

  .sub {
    padding-left: var(--s4);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
