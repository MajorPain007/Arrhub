<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import { look } from '../lib/look.svelte.ts';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Empty from '../components/Empty.svelte';
  import FieldPicker from '../components/FieldPicker.svelte';
  import Icon from '../components/Icon.svelte';
  import ImportDialog from '../components/ImportDialog.svelte';
  import Menu from '../components/Menu.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import WantedTable from '../components/WantedTable.svelte';
  import { posterUrl, send } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { segmentsOf } from '../lib/menu.ts';
  import { read, write } from '../lib/pick.ts';
  import { live, watchQueue } from '../lib/queue.svelte.ts';
  import { hrefFor, parseHash } from '../lib/router.ts';
  import { startSearch } from '../lib/searches.svelte.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import {
    arrWantedFields,
    defaultWantedView,
    interactiveTarget,
    rowRoute,
    searchAll,
    searchSelected,
    storedWantedFields,
    unmonitorCall,
    wantedCells,
    wantedFields,
    wantedFieldsKey,
    wantedPageCount,
    wantedRows,
    wantedSorts,
    wantedUrl,
    type ArrType,
    type Kind,
    type WantedFilter,
    type WantedPage,
    type WantedRow,
  } from '../lib/wanted.ts';

  let { instance, kind }: { instance: Instance; kind: Kind } = $props();
  let type = $derived(instance.type as ArrType);
  let page = $state(1);
  let data = $state<WantedPage | null>(null);
  let error = $state('');
  let actionError = $state('');
  let busy = $state(false);
  let selected = $state<number[]>([]);
  let allOpen = $state(false);
  let unmonitorOpen = $state(false);
  let optioning = $state(false);
  let importOpen = $state(false);
  let filter = $state<WantedFilter>('monitored');
  const startView = () => defaultWantedView(instance.type as ArrType);
  const fieldsKey = () => `${wantedFieldsKey(instance.type as ArrType)}.${kind}${look.arr ? '.arr' : ''}`;
  let sortKey = $state(startView().sortKey);
  let direction = $state(startView().direction);
  const startFields = () => storedWantedFields(instance.type as ArrType, kind, read(fieldsKey()), look.arr ? arrWantedFields(instance.type as ArrType, kind) : undefined);
  let fields = $state(startFields());
  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));

  let rows = $derived(data ? wantedRows(type, data) : []);
  let cells = $derived(new Map((data?.records ?? []).map((r) => [r.id, wantedCells(type, kind, r, { instance: instance.id, queue: live.queue?.items ?? [] })])));
  let allSelected = $derived(rows.length > 0 && rows.every((r) => selected.includes(r.id)));
  const label = (k: Kind) => (k === 'missing' ? t('calendar.status.missing') : t('lib.quick.cutoff'));
  const per = (text: 'searchStarted' | 'unmonitored' | 'unmonitorAsk' | 'unmonitorHint') => `wanted.${text}.${type}` as const;

  const labeled = ['inCinemas', 'digital', 'physical', 'runtime', 'lastSearched'];

  let latest = 0;

  async function load() {
    const mine = ++latest;
    try {
      const fresh = await request<WantedPage>('GET', wantedUrl(type, instance.id, kind, page, { filter, sortKey, direction }));
      if (mine !== latest) return;
      data = fresh;
      page = Math.min(page, wantedPageCount(fresh));
      error = '';
    } catch (e) {
      if (mine === latest) error = messageOf(e);
    }
  }

  $effect(() => {
    void [kind, page, filter, sortKey, direction];
    data = null;
    selected = [];
    void load();
  });

  $effect(() => watchQueue());

  function setFields(next: string[]) {
    fields = storedWantedFields(type, kind, JSON.stringify(next));
    write(fieldsKey(), fields);
  }

  function restart(set: () => void) {
    set();
    page = 1;
  }

  function toggle(id: number) {
    selected = selected.includes(id) ? selected.filter((i) => i !== id) : [...selected, id];
  }

  function toggleAll() {
    selected = allSelected ? [] : rows.map((r) => r.id);
  }

  async function searchChosen() {
    busy = true;
    try {
      await send(searchSelected(type, instance.id, selected));
      actionError = '';
      toast(t(per('searchStarted'), { count: selected.length }));
    } catch (e) {
      actionError = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function searchOne(row: WantedRow) {
    busy = true;
    try {
      await send(searchSelected(type, instance.id, [row.id]));
      actionError = '';
      toast(t('wanted.searchStartedFor', { title: `${row.title} ${row.detail}` }));
    } catch (e) {
      actionError = messageOf(e);
    } finally {
      busy = false;
    }
  }

  const interactive = (row: WantedRow) => startSearch(instance.id, type, interactiveTarget(type, row), `${row.title} · ${row.detail}`);

  function sortBy(key: string) {
    restart(() => {
      direction = key === sortKey && direction === 'ascending' ? 'descending' : 'ascending';
      sortKey = key;
    });
  }

  async function searchEverything() {
    actionError = '';
    await send(searchAll(type, instance.id, kind));
    toast(t('wanted.searchAllStarted', { kind: label(kind) }));
  }

  async function unmonitor() {
    const ids = selected;
    actionError = '';
    await send(unmonitorCall(type, instance.id, ids));
    selected = [];
    toast(t(per('unmonitored'), { count: ids.length }));
    await load();
  }
</script>

<Toolbar
  label={t('wanted.title')}
  {segments}
  actions={[
    ...(!look.arr || selected.length ? [{ label: t('lib.searchSelected'), icon: look.arr ? ('search' as const) : ('check' as const), disabled: busy || selected.length === 0, onclick: searchChosen }] : []),
    ...(!look.arr || !selected.length ? [{ label: t('lib.searchAll'), icon: 'search' as const, disabled: busy, onclick: () => (allOpen = true) }] : []),
    { label: t('wanted.unmonitorSelected'), icon: 'bookmark', group: 1, disabled: busy || selected.length === 0, onclick: () => (unmonitorOpen = true) },
    ...(kind === 'missing' ? [{ label: t('wanted.manualImport'), icon: 'inbox' as const, group: 2, onclick: () => (importOpen = true) }] : []),
    { label: t('wanted.options'), icon: 'settings', end: true, onclick: () => (optioning = true) },
  ]}
>
  {#if look.arr}
    <Menu label={t('wanted.filter')} icon="filter" iconly>
      {#each ['monitored', 'unmonitored'] as const as f (f)}
        <button class="btn" class:primary={filter === f} aria-pressed={filter === f} onclick={() => restart(() => (filter = f))}>{f === 'monitored' ? t('wanted.monitored') : t('calendar.status.unmonitored')}</button>
      {/each}
    </Menu>
  {/if}
</Toolbar>
<div class="page">
  {#if !look.arr}<div class="filters">
    <label class="field"><span>{t('wanted.filter')}</span>
      <select class="input" value={filter} onchange={(e) => restart(() => (filter = e.currentTarget.value as WantedFilter))}>
        <option value="monitored">{t('wanted.monitored')}</option>
        <option value="unmonitored">{t('calendar.status.unmonitored')}</option>
      </select>
    </label>
    <label class="field"><span>{t('release.sortBy')}</span>
      <select class="input" value={sortKey} onchange={(e) => restart(() => (sortKey = e.currentTarget.value))}>
        {#each wantedSorts(type) as o (o.key)}<option value={o.key}>{o.label}</option>{/each}
      </select>
    </label>
    <button class="btn small" aria-label={direction === 'ascending' ? t('wanted.sortDescending') : t('wanted.sortAscending')} onclick={() => restart(() => (direction = direction === 'ascending' ? 'descending' : 'ascending'))}>
      <Icon name="sort" size={16} />{direction === 'ascending' ? t('release.ascending') : t('release.descending')}
    </button>
  </div>{/if}
  {#if error}
    <Notice>{t('wanted.failed', { error })}</Notice>
  {/if}
  {#if actionError}
    <Notice>{actionError}</Notice>
  {/if}

  {#if data === null && !error}
    <Skeleton rows={3} label={t('wanted.loading', { kind: label(kind) })} />
  {:else if data && rows.length === 0}
    <Empty icon="check" text={kind === 'missing' ? t('wanted.noneMissing') : t('wanted.noneCutoff')} />
  {/if}

  {#if rows.length > 0 && !look.arr}
    <label class="check"><input type="checkbox" checked={allSelected} onchange={toggleAll} />{t('wanted.selectPage', { count: data?.totalRecords ?? 0 })}</label>
  {/if}
  {#if look.arr}
    {#if rows.length}<WantedTable {type} instance={instance.id} {rows} {cells} columns={wantedFields(type, kind).filter((f) => fields.includes(f.key))} total={data?.totalRecords ?? 0} bind:selected sort={{ sort: sortKey, ascending: direction === 'ascending', onsort: sortBy }} {controls} />{/if}
  {:else}
  <div class="list">
    {#each rows as row, i (row.id)}
      {@const cell = cells.get(row.id)}
      <div class="row scrim rise" style:--i={i}>
        <input type="checkbox" checked={selected.includes(row.id)} onchange={() => toggle(row.id)} aria-label={t('files.select', { name: `${row.title} ${row.detail}` })} />
        <a class="thumb" href={hrefFor(rowRoute(type, instance.id, row))} tabindex="-1" aria-hidden="true"><Poster src={posterUrl({ instance: instance.id, seriesId: row.seriesId, movieId: row.movieId })} title={row.title} width="40px" /></a>
        <span class="meta">
          <span class="name"><a class="link" href={hrefFor(rowRoute(type, instance.id, row))}>{row.title}</a> <span class="dim">{row.detail}</span></span>
          <span class="facts dim">
            {#each wantedFields(type, kind).filter((f) => fields.includes(f.key)) as f (f.key)}
              {#if cell?.[f.key]}<span title={f.label}>{labeled.includes(f.key) ? `${f.label}: ` : ''}{cell[f.key]}</span>{/if}
            {/each}
          </span>
        </span>
        <span class="buttons">
          {@render controls(row)}
        </span>
      </div>
    {/each}
  </div>
  {/if}

  {#if data && wantedPageCount(data) > 1}
    <div class="pager">
      <button class="btn small" disabled={page <= 1} onclick={() => (page -= 1)}>{t('wanted.previous')}</button>
      <span class="dim">{t('pager.page', { page: data.page, pages: wantedPageCount(data) })}</span>
      <button class="btn small" disabled={page >= wantedPageCount(data)} onclick={() => (page += 1)}>{t('wanted.next')}</button>
    </div>
  {/if}
</div>

{#snippet controls(row: WantedRow)}
          <button class="btn small ghost" title={t('episode.autoSearch')} aria-label={t('wanted.autoSearchOf', { title: `${row.title} ${row.detail}` })} disabled={busy} onclick={() => searchOne(row)}><Icon name="search" size={16} /></button>
          <button class="btn small ghost" title={t('detail.interactive')} aria-label={t('wanted.interactiveOf', { title: `${row.title} ${row.detail}` })} onclick={() => interactive(row)}><Icon name="user" size={16} /></button>
{/snippet}

<ConfirmDialog bind:open={allOpen} title={t('wanted.searchAllAsk', { kind: label(kind) })} label={t('lib.searchAll')} onconfirm={searchEverything}>
  <p>{t(`wanted.searchAllHint.${kind}.${type}`, { name: instance.name || instance.id, count: data?.totalRecords ?? 0 })}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={unmonitorOpen} title={t(per('unmonitorAsk'), { count: selected.length })} label={t('wanted.unmonitor')} onconfirm={unmonitor}>
  <p>{t(per('unmonitorHint'), { name: instance.name || instance.id, count: selected.length })}</p>
</ConfirmDialog>

<FieldPicker bind:open={optioning} title={t('wanted.optionsTitle')} options={wantedFields(type, kind)} value={fields} onchange={setFields} />

<ImportDialog bind:open={importOpen} {instance} />

<style>
  .page,
  .list {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    max-width: 1100px;
  }

  input[type='checkbox'] {
    flex: none;
    width: 18px;
    height: 18px;
    accent-color: var(--acc);
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    box-shadow: var(--lg-edge);
  }

  .link {
    color: inherit;
  }

  .link:hover {
    color: var(--acc-hover);
    text-decoration: underline;
  }

  .buttons {
    display: flex;
    flex: none;
    gap: var(--s1);
    margin-left: auto;
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--s3);
  }

  .filters .field {
    margin: 0;
  }

  .filters .btn {
    min-height: var(--tap);
  }

  .meta {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--s1);
    min-width: 0;
  }

  .name {
    overflow-wrap: anywhere;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1) var(--s3);
    font-size: var(--fs-s);
  }

  .pager {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--s3);
  }
</style>
