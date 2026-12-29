<script lang="ts">
  import Dialog from '../components/Dialog.svelte';
  import Empty from '../components/Empty.svelte';
  import Menu from '../components/Menu.svelte';
  import Notice from '../components/Notice.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import { categoriesText, categoryNames, detailsOf, eventLabel, eventTypes, historyPage, historyPath, pagesOf, parametersOf, queryOf, type Category, type EventType, type HistoryPage, type HistoryRecord } from '../lib/indexerhistory.ts';
  import type { Instance } from '../lib/instances.ts';
  import { apiBase, whenText } from '../lib/system.ts';

  let { instance }: { instance: Instance } = $props();
  let api = $derived(apiBase(instance.id, instance.type));
  let page = $state(1);
  let event = $state<EventType | ''>('');
  let indexer = $state(0);
  let indexers = $state<{ id: number; name: string }[]>([]);
  let data = $state<HistoryPage | null>(null);
  let error = $state('');
  let busy = $state(false);
  let shown = $state<HistoryRecord | null>(null);
  let detailOpen = $state(false);
  let asked = 0;

  let names = $derived(new Map(indexers.map((i) => [i.id, i.name])));
  let categories = $state(new Map<number, string>());

  async function load() {
    const n = ++asked;
    busy = true;
    try {
      const answer = historyPage(await request<Partial<HistoryPage>>('GET', historyPath(api, page, event, indexer)));
      if (n !== asked) return;
      data = answer;
      error = '';
    } catch (e) {
      if (n === asked) error = messageOf(e);
    } finally {
      if (n === asked) busy = false;
    }
  }

  async function loadIndexers() {
    indexers = await request<{ id: number; name: string }[]>('GET', `${api}/indexer`)
      .then((list) => list.sort((a, b) => a.name.localeCompare(b.name)))
      .catch(() => []);
  }

  async function loadCategories() {
    categories = await request<Category[]>('GET', `${api}/indexer/categories`)
      .then(categoryNames)
      .catch(() => new Map<number, string>());
  }

  loadIndexers();
  loadCategories();
  load();

  function filter() {
    page = 1;
    load();
  }

  function go(to: number) {
    page = to;
    load();
  }

  function open(r: HistoryRecord) {
    shown = r;
    detailOpen = true;
  }
</script>

<Toolbar label={t('menu.history')} actions={[{ label: t('stats.refresh'), icon: 'refresh', disabled: busy, onclick: load }]}>
  <Menu label={t('wanted.filter')} icon="filter" iconly>
    <label class="field">
      <span>{t('ihist.eventType')}</span>
      <select class="input" bind:value={event} onchange={filter}>
        <option value="">{t('ihist.all')}</option>
        {#each eventTypes as e (e)}<option value={e}>{eventLabel(e)}</option>{/each}
      </select>
    </label>
    <label class="field">
      <span>{t('ihist.indexer')}</span>
      <select class="input" bind:value={indexer} onchange={filter}>
        <option value={0}>{t('ihist.allIndexers')}</option>
        {#each indexers as i (i.id)}<option value={i.id}>{i.name}</option>{/each}
      </select>
    </label>
  </Menu>
</Toolbar>

{#if error}
  <Notice>{t('ihist.failed', { error })}</Notice>
{:else if !data}
  <Skeleton rows={6} label={t('ihist.loading')} />
{:else if data.records.length === 0}
  <Empty icon="inbox" text={t('ihist.empty')} />
{:else}
  <table class="list">
    <thead>
      <tr><th>{t('ihist.eventType')}</th><th>{t('ihist.indexer')}</th><th>{t('ihist.query')}</th><th>{t('ihist.parameters')}</th><th>{t('ihist.data.categories')}</th><th>{t('ihist.date')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr>
    </thead>
    <tbody>
      {#each data.records as r (r.id)}
        <tr>
          <td data-label={t('ihist.eventType')}><span class="badge" class:ok={r.successful} class:err={!r.successful}>{eventLabel(r.eventType)}</span>{#if !r.successful}<span class="sr">{t('ihist.failedEvent')}</span>{/if}</td>
          <td data-label={t('ihist.indexer')}>{names.get(r.indexerId) ?? r.indexerId}</td>
          <td data-label={t('ihist.query')} class="text">{queryOf(r) || '–'}</td>
          <td data-label={t('ihist.parameters')}>{parametersOf(r) || '–'}</td>
          <td data-label={t('ihist.data.categories')}>{categoriesText(r.data.categories, categories) || '–'}</td>
          <td data-label={t('ihist.date')}>{whenText(r.date)}</td>
          <td class="end"><button class="btn small" onclick={() => open(r)}>{t('ihist.details')}</button></td>
        </tr>
      {/each}
    </tbody>
  </table>
  <div class="pager">
    <button class="btn small" disabled={busy || page <= 1} onclick={() => go(page - 1)}>{t('pager.newer')}</button>
    <span class="dim">{t('pager.page', { page, pages: pagesOf(data.totalRecords) })}</span>
    <button class="btn small" disabled={busy || page >= pagesOf(data.totalRecords)} onclick={() => go(page + 1)}>{t('pager.older')}</button>
  </div>
{/if}

<Dialog bind:open={detailOpen} title={t('ihist.detailsTitle')}>
  {#if shown}
    <dl class="facts">
      <dt>{t('ihist.eventType')}</dt><dd>{eventLabel(shown.eventType)}</dd>
      <dt>{t('ihist.indexer')}</dt><dd>{names.get(shown.indexerId) ?? shown.indexerId}</dd>
      <dt>{t('ihist.date')}</dt><dd>{whenText(shown.date)}</dd>
      <dt>{t('arr.status')}</dt><dd>{shown.successful ? t('ihist.successful') : t('ihist.failedEvent')}</dd>
      {#each detailsOf(shown) as d (d.label)}<dt>{d.label}</dt><dd>{d.label === t('ihist.data.categories') ? categoriesText(d.value, categories) : d.value}</dd>{/each}
    </dl>
  {/if}
  <div class="actions"><button class="btn" onclick={() => (detailOpen = false)}>{t('common.close')}</button></div>
</Dialog>

<style>
  .pager {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--s3);
    margin-top: var(--s3);
  }

  .text {
    overflow-wrap: anywhere;
  }

  .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s1) var(--s4);
    margin: 0 0 var(--s4);
  }

  dt {
    color: var(--dim);
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>
