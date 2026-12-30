<script lang="ts">
  import BulkBar from '../components/BulkBar.svelte';
  import Dialog from '../components/Dialog.svelte';
  import FieldPicker from '../components/FieldPicker.svelte';
  import Icon from '../components/Icon.svelte';
  import Menu from '../components/Menu.svelte';
  import MenuItem from '../components/MenuItem.svelte';
  import MultiPick from '../components/MultiPick.svelte';
  import Notice from '../components/Notice.svelte';
  import OptionsHead from '../components/OptionsHead.svelte';
  import SortHead from '../components/SortHead.svelte';
  import Loading from '../components/Loading.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { picker } from '../lib/picker.ts';
  import { ApiError, messageOf, request } from '../lib/api.ts';
  import { sizeText } from '../lib/format.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { downloadPath, filterHits, grabCall, grabEach, hitRows, repeat, searchPath, searchTypes, sortHits, type Category, type Hit, type HitRecord, type HitSort } from '../lib/prowlarrsearch.ts';
  import { rowStep } from '../lib/releases.ts';
  import { saveFile } from '../lib/save.ts';
  import { apiBase } from '../lib/system.ts';
  import { keepFields, storedFields } from '../lib/tablefields.ts';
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
  let ready = $state(false);
  let optionsOpen = $state(false);

  let rows = $state<Hit[] | null>(null);
  let error = $state('');
  let busy = $state(false);
  let filter = $state('');
  let sortKey = $state<HitSort>('age');
  let direction = $state<'asc' | 'desc'>('asc');
  const pick = picker<string>();
  let picked = $state<string[]>([]);
  let results = $state<Record<string, string>>({});
  let working = $state<string[]>([]);

  let raw: HitRecord[] = [];
  let asked = $state('');
  let current = $derived(JSON.stringify([query, type, indexerIds, categoryIds]));
  let asksMore = $derived(!!rows?.length && asked === current);

  let limit = $state(rowStep);
  let shown = $derived(rows ? sortHits(filterHits(rows, filter), sortKey, direction) : []);

  $effect(() => {
    void [rows, filter, sortKey, direction];
    limit = rowStep;
  });
  const columns = (): { key: HitSort; label: string }[] => [
    { key: 'protocol', label: t('psearch.col.protocol') },
    { key: 'age', label: t('release.col.age') },
    { key: 'title', label: t('release.col.title') },
    { key: 'indexer', label: t('release.col.indexer') },
    { key: 'size', label: t('release.col.size') },
    { key: 'files', label: t('psearch.col.files') },
    { key: 'grabs', label: t('psearch.col.grabs') },
    { key: 'peers', label: t('release.col.peers') },
    { key: 'category', label: t('psearch.col.category') },
  ];
  let fields = $state(storedFields('prowlarrsearch', columns().map((c) => c.key), ['files']));
  let optioning = $state(false);
  let cells = $derived(columns().filter((c) => fields.includes(c.key)));
  let allPicked = $derived(shown.length > 0 && shown.every((h) => picked.includes(h.guid)));

  function by(key: string) {
    direction = sortKey === key && direction === 'asc' ? 'desc' : 'asc';
    sortKey = key as HitSort;
  }

  async function loadChoices() {
    try {
      [indexers, categories] = await Promise.all([request<typeof indexers>('GET', `${api}/indexer`), request<Category[]>('GET', `${api}/indexer/categories`)]);
    } catch (e) {
      loadError = messageOf(e);
    }
    ready = true;
  }

  loadChoices().then(() => {
    if (!repeat.query) return;
    ({ query, type, indexerIds, categories: categoryIds } = repeat.query);
    repeat.query = null;
    void search();
  });

  async function search() {
    if (busy || !indexers.length) return;
    busy = true;
    error = '';
    const again = asksMore;
    const wanted = current;
    try {
      const found = await request<HitRecord[]>('GET', searchPath(api, $state.snapshot({ query, type, indexerIds, categories: categoryIds }), again ? raw.length : 0));
      raw = again ? [...raw, ...found] : found;
      rows = hitRows(raw);
      asked = wanted;
      if (!again) {
        picked = [];
        results = {};
      }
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
</script>

<Toolbar label={t('menu.search')} actions={[{ label: t('wanted.options'), icon: 'options', end: true, onclick: () => (optioning = true) }]}>
  <Menu label={t('library.sort')} icon="sort" iconly>
    {#each columns() as c (c.key)}<MenuItem label={c.label} on={sortKey === c.key} order={direction} onclick={() => by(c.key)} />{/each}
  </Menu>
  <Menu label={t('wanted.filter')} icon="filter" iconly active={filter !== ''}>
    <input class="input" type="search" placeholder={t('psearch.filter')} aria-label={t('psearch.filter')} bind:value={filter} />
  </Menu>
</Toolbar>

{#if loadError}<Notice>{t('psearch.loadFailed', { error: loadError })}</Notice>{/if}

{#if error}
  <Notice>{t('psearch.failed', { error })}</Notice>
{:else if busy && !asksMore}
  <Loading ripple />
{:else if ready && !loadError && indexers.length === 0}
  <div class="first"><p>{t('prowlarr.noIndexers')}</p><a class="btn primary" href="#/app/{instance.id}">{t('prowlarr.addNew')}</a></div>
{:else if rows?.length === 0}
  <div class="first"><p>{t('psearch.noneYet')}</p></div>
{:else if rows}
  <table class="list hits">
    <thead>
      <tr>
        <th class="check-col"><input type="checkbox" aria-label={t('library.selectAll')} checked={allPicked} onchange={() => (picked = allPicked ? [] : shown.map((h) => h.guid))} /></th>
        {#each cells as c (c.key)}<SortHead label={c.label} by={c.key} sort={sortKey} ascending={direction === 'asc'} onsort={by} />{/each}
        <th class="flag" title={t('psearch.col.flags')}><Icon name="flag" size={14} /></th>
        <OptionsHead onoptions={() => (optioning = true)} />
      </tr>
    </thead>
    <tbody>
      {#each shown.slice(0, limit) as hit (hit.guid)}
        <tr>
          <td class="check-col"><input type="checkbox" aria-label={t('arr.selectName', { name: hit.title })} checked={picked.includes(hit.guid)} onclick={(e) => (picked = pick(picked, shown.map((x) => x.guid), hit.guid, e.shiftKey))} /></td>
          {#each cells as c (c.key)}
            <td data-label={c.label} class={c.key}>
              {#if c.key === 'protocol'}<span class="badge {hit.protocol}">{hit.protocol === 'usenet' ? 'nzb' : hit.protocol}</span>
              {:else if c.key === 'title'}{hit.title}{#if results[hit.guid]}<small class="error">{results[hit.guid]}</small>{/if}
              {:else if c.key === 'size'}{sizeText(hit.size)}
              {:else if c.key === 'category'}{#each hit.categories as name, n (n)}<span class="badge category">{name}</span>{/each}
              {:else}{hit[c.key] ?? ''}{/if}
            </td>
          {/each}
          <td class="flag" title={hit.flags.join(', ')}>{#if hit.flags.length}<Icon name="flag" size={14} />{/if}</td>
          <td class="end">
            <button type="button" class="btn ghost row" class:done={results[hit.guid] === ''} disabled={working.includes(hit.guid)} title={t(results[hit.guid] === '' ? 'psearch.grabbed' : 'psearch.grab')} aria-label={t('psearch.grabOne', { title: hit.title })} onclick={() => grab([hit.guid])}><Icon name={results[hit.guid] === '' ? 'check' : 'download'} size={12} /></button>
            <button type="button" class="btn ghost row" title={t('release.download')} aria-label={t('psearch.downloadOne', { title: hit.title })} onclick={() => download(hit)}><Icon name="save" size={12} /></button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
  {#if shown.length > limit}<button type="button" class="btn more" onclick={() => (limit += rowStep)}>{t('release.more', { count: Math.min(rowStep, shown.length - limit) })}</button>{/if}
{/if}

<BulkBar label={t('menu.search')}>
  <div class="part query">
    <label for="ps-query">{t('psearch.query')}</label>
    <div class="join">
      <input id="ps-query" class="input" type="search" bind:value={query} enterkeyhint="search" onkeydown={(e) => e.key === 'Enter' && search()} />
      <button type="button" class="btn" title={t('psearch.changeOptions')} aria-label={t('psearch.changeOptions')} onclick={() => (optionsOpen = true)}><Icon name="search" size={14} /></button>
    </div>
  </div>
  <div class="part"><span>{t('psearch.indexers')}</span><MultiPick label={t('psearch.indexers')} options={indexers.filter((i) => i.enable)} bind:value={indexerIds} /></div>
  <div class="part"><span>{t('psearch.categories')}</span><MultiPick label={t('psearch.categories')} options={categories.flatMap((c) => [c, ...(c.subCategories ?? []).map((s) => ({ ...s, sub: true }))])} bind:value={categoryIds} /></div>
  <div class="end run">
    {picked.length ? t('psearch.pickedOf', { selectedCount: picked.length, itemCount: shown.length }) : asksMore ? t('psearch.found', { itemCount: shown.length }) : indexerIds.length ? t('psearch.searchSome', { count: indexerIds.length }) : t('psearch.searchAll')}
    <span class="buttons">
      {#if rows?.length}<button type="button" class="btn grab" disabled={working.length > 0 || !picked.length} onclick={() => grab([...picked])}>{t('psearch.grabMany')}</button>{/if}
      <button type="button" class="btn primary" disabled={busy || !indexers.length} onclick={search}>{t(asksMore ? 'psearch.more' : 'psearch.run')}</button>
    </span>
  </div>
</BulkBar>

<Dialog bind:open={optionsOpen} title={t('psearch.options')}>
  <h3>{t('psearch.searchType')}</h3>
  <select class="input type" aria-label={t('psearch.searchType')} bind:value={type}>{#each searchTypes() as s (s.value)}<option value={s.value}>{s.name}</option>{/each}</select>
  <div class="actions">
    <input class="input" type="search" aria-label={t('psearch.query')} bind:value={query} />
    <button type="button" class="btn" onclick={() => (optionsOpen = false)}>{t('common.close')}</button>
  </div>
</Dialog>

<FieldPicker bind:open={optioning} title={t('library.tableOptions')} options={columns()} value={fields} onchange={(next) => (fields = keepFields('prowlarrsearch', next))} />

<style>
  .more {
    margin-top: var(--s3);
  }

  .first {
    margin-top: 27px;
    font-size: 20px;
    text-align: center;
  }

  .first p {
    margin: 0 0 47px;
  }

  .part {
    display: grid;
    gap: 6px;
    align-self: flex-start;
    width: 250px;
    margin-right: 10px;
    font-weight: 700;
  }

  .part.query {
    width: 227px;
  }

  .join {
    display: flex;
  }

  .join .input {
    min-width: 0;
    border-radius: 4px 0 0 4px;
  }

  .join .btn {
    width: 47px;
    min-height: 35px;
    border-radius: 0 4px 4px 0;
  }

  .flag {
    width: 50px;
  }

  .type {
    max-width: 200px;
  }

  @media (min-width: 1000px) {
    .hits {
      table-layout: fixed;
    }

    .hits td {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .hits :global(:is(th, td):is(.protocol, .end)) {
      width: 90px;
    }

    .hits :global(:is(th, td):is(.age, .size, .files, .grabs, .peers)) {
      width: 75px;
    }

    .hits :global(:is(th, td).indexer) {
      width: 130px;
    }

    .hits :global(:is(th, td).category) {
      width: 170px;
    }
  }

  .done {
    color: var(--ok);
  }

  .error {
    display: block;
    color: var(--err);
  }

  @media (max-width: 768px) {
    .part,
    .part.query {
      width: calc(50% - 5px);
      margin-right: 0;
    }

    .part.query {
      width: 100%;
    }
  }
</style>
