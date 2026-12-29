<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Pager from '../components/Pager.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Dialog from '../components/Dialog.svelte';
  import Menu from '../components/Menu.svelte';
  import FieldPicker from '../components/FieldPicker.svelte';
  import MenuItem from '../components/MenuItem.svelte';
  import Notice from '../components/Notice.svelte';
  import OptionsHead from '../components/OptionsHead.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import { categoriesText, categoryNames, clearHistoryCall, detailsOf, eventIcon, eventLabel, historyPage, historyPath, pagesOf, parametersOf, queryAgain, queryOf, type Category, type EventType, type HistoryPage, type HistoryRecord } from '../lib/indexerhistory.ts';
  import type { Instance } from '../lib/instances.ts';
  import { repeat } from '../lib/prowlarrsearch.ts';
  import { apiBase, dayCell, whenText } from '../lib/system.ts';
  import { keepFields, storedFields } from '../lib/tablefields.ts';

  let { instance }: { instance: Instance } = $props();
  let api = $derived(apiBase(instance.id, instance.type));
  let page = $state(1);
  let event = $state<EventType | 'failed' | ''>('');
  let indexers = $state<{ id: number; name: string }[]>([]);
  let data = $state<HistoryPage | null>(null);
  let error = $state('');
  let busy = $state(false);
  let shown = $state<HistoryRecord | null>(null);
  let detailOpen = $state(false);
  let asked = 0;
  let clearOpen = $state(false);
  let optioning = $state(false);

  const columns = () =>
    [
      { key: 'indexer', label: t('ihist.indexer') },
      { key: 'query', label: t('ihist.query') },
      { key: 'parameters', label: t('ihist.parameters') },
      { key: 'grabTitle', label: t('ihist.data.grabTitle') },
      { key: 'queryType', label: t('ihist.data.queryType') },
      { key: 'categories', label: t('ihist.data.categories') },
      { key: 'date', label: t('ihist.date') },
      { key: 'source', label: t('ihist.data.source') },
      { key: 'host', label: t('ihist.data.host') },
      { key: 'elapsedTime', label: t('ihist.elapsed') },
    ] as const;
  let fields = $state(storedFields('prowlarrhistory', columns().map((c) => c.key), ['grabTitle', 'queryType', 'source', 'host']));
  let cells = $derived(columns().filter((c) => fields.includes(c.key)));

  function cell(r: HistoryRecord, key: string): string {
    if (key === 'indexer') return names.get(r.indexerId) ?? String(r.indexerId);
    if (key === 'query') return queryOf(r);
    if (key === 'parameters') return parametersOf(r);
    if (key === 'categories') return categoriesText(r.data.categories, categories);
    if (key === 'date') return dayCell(r.date);
    if (key === 'elapsedTime') return r.data.elapsedTime ? `${r.data.elapsedTime}ms` : '';
    return r.data[key] ?? '';
  }

  async function clear() {
    const c = clearHistoryCall(api);
    await request(c.method, c.path, c.body);
    go(1);
  }

  function again(r: HistoryRecord) {
    repeat.query = queryAgain(r);
    location.hash = `#/app/${instance.id}/search`;
  }

  let names = $derived(new Map(indexers.map((i) => [i.id, i.name])));
  let categories = $state(new Map<number, string>());

  async function load() {
    const n = ++asked;
    busy = true;
    try {
      const answer = historyPage(await request<Partial<HistoryPage>>('GET', historyPath(api, page, event)));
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

  function go(to: number) {
    page = to;
    load();
  }

  function open(r: HistoryRecord) {
    shown = r;
    detailOpen = true;
  }
</script>

<Toolbar
  label={t('menu.history')}
  actions={[
    { label: t('stats.refresh'), icon: 'refresh', disabled: busy, onclick: load },
    { label: t('log.clearEvents'), icon: 'trash', disabled: !data?.records.length, onclick: () => (clearOpen = true) },
    { label: t('wanted.options'), icon: 'options', end: true, onclick: () => (optioning = true) },
  ]}
>
  <Menu label={t('wanted.filter')} icon="filter" iconly active={event !== ''}>
    {#each ['', 'releaseGrabbed', 'indexerRss', 'indexerQuery', 'indexerAuth', 'failed'] as const as e (e)}
      <MenuItem label={e === '' ? t('ihist.all') : e === 'failed' ? t('ihist.failedOnly') : eventLabel(e)} on={event === e} onclick={() => ((event = e), go(1))} />
    {/each}
  </Menu>
</Toolbar>

{#if error}
  <Notice>{t('ihist.failed', { error })}</Notice>
{:else if !data}
  <Skeleton rows={6} label={t('ihist.loading')} />
{:else if data.records.length === 0}
  <Notice kind="info">{t('ihist.empty')}</Notice>
{:else}
  <table class="list">
    <thead>
      <tr><th class="kind"><span class="sr">{t('ihist.eventType')}</span></th>{#each cells as c (c.key)}<th>{c.label}</th>{/each}<OptionsHead onoptions={() => (optioning = true)} /></tr>
    </thead>
    <tbody>
      {#each data.records as r (r.id)}
        <tr>
          <td class="kind" class:failed={!r.successful} title={eventLabel(r.eventType)}><Icon name={eventIcon(r.eventType)} size={14} /><span class="sr">{eventLabel(r.eventType)}{#if !r.successful} {t('ihist.failedEvent')}{/if}</span></td>
          {#each cells as c (c.key)}<td data-label={c.label} class="text" title={c.key === 'date' ? whenText(r.date) : undefined}>{cell(r, c.key)}</td>{/each}
          <td class="end">
            <button class="btn ghost row" title={t('ihist.details')} aria-label={t('ihist.details')} onclick={() => open(r)}><Icon name="info" size={12} /></button>
            {#if r.eventType === 'indexerQuery'}<button class="btn ghost row" title={t('ihist.repeat')} aria-label={t('ihist.repeat')} onclick={() => again(r)}><Icon name="search" size={12} /></button>{/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
  <Pager {page} pages={pagesOf(data.totalRecords)} total={data.totalRecords} disabled={busy} onpage={go} />
{/if}

<FieldPicker bind:open={optioning} title={t('library.tableOptions')} options={[...columns()]} value={fields} onchange={(next) => (fields = keepFields('prowlarrhistory', next))} />

<ConfirmDialog bind:open={clearOpen} title={t('ihist.clear')} label={t('log.clearEvents')} danger onconfirm={clear}>
  <p>{t('ihist.clearText', { appName: instance.name })}</p>
</ConfirmDialog>

<Dialog bind:open={detailOpen} title={shown ? eventLabel(shown.eventType) : ''}>
  {#if shown}
    <dl class="facts">
      <dt>{t('ihist.indexer')}</dt><dd>{names.get(shown.indexerId) ?? shown.indexerId}</dd>
      <dt>{t('ihist.date')}</dt><dd>{whenText(shown.date)}</dd>
      <dt>{t('arr.status')}</dt><dd>{shown.successful ? t('ihist.successful') : t('ihist.failedEvent')}</dd>
      {#each detailsOf(shown) as d}<dt>{d.label}</dt><dd>{d.label === t('ihist.data.categories') ? categoriesText(d.value, categories) : d.value}</dd>{/each}
    </dl>
  {/if}
  <div class="actions"><button class="btn" onclick={() => (detailOpen = false)}>{t('common.close')}</button></div>
</Dialog>

<style>
  .kind {
    width: 35px;
  }

  .failed {
    color: var(--err);
  }

  .text {
    overflow-wrap: anywhere;
  }

  .facts {
    display: grid;
    grid-template-columns: 160px 1fr;
    gap: var(--s1) var(--s4);
    margin: 0 0 var(--s4);
  }

  dt {
    font-weight: 700;
    text-align: right;
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>
