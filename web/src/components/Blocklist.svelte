<script lang="ts">
  import { untrack } from 'svelte';
  import Pager from './Pager.svelte';
  import { hrefFor } from '../lib/router.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import FieldPicker from './FieldPicker.svelte';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import MenuItem from './MenuItem.svelte';
  import OptionsHead from './OptionsHead.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import SortHead from './SortHead.svelte';
  import Toolbar from './Toolbar.svelte';
  import { send } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import {
    blocklistAllIds,
    blocklistClearCalls,
    blocklistDetails,
    blocklistEpisodesUrl,
    blocklistFormats,
    blocklistLanguages,
    blocklistPageUrl,
    blocklistQuality,
    blocklistSorts,
    blocklistRoute,
    blocklistTitle,
    clearText,
    defaultBlocklistSort,
    episodeLabel,
    type BlocklistEntry,
    type Direction,
  } from '../lib/blocklist.ts';
  import type { Instance } from '../lib/instances.ts';
  import { apiBase, blocklistRemove, dayCell, whenText } from '../lib/system.ts';
  import { keepFields, storedFields } from '../lib/tablefields.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { instance }: { instance: Instance } = $props();
  let base = $derived(apiBase(instance.id, instance.type));
  let type = $derived(instance.type as ArrType);
  let sorts = $derived(blocklistSorts(type));

  let items = $state<BlocklistEntry[] | null>(null);
  type Ep = { id: number; seasonNumber: number; episodeNumber: number };
  let episodes = $state<Ep[] | null>([]);
  let latest = 0;
  let total = $state(0);
  let page = $state(1);
  let sortKey = $state(defaultBlocklistSort.key);
  let direction = $state<Direction>(defaultBlocklistSort.direction);
  let chosen = $state<number[]>([]);
  let removing = $state<number[]>([]);
  let error = $state('');
  let open = $state(false);
  let clearing = $state(false);
  let info = $state<BlocklistEntry | null>(null);
  let infoOpen = $state(false);
  let optioning = $state(false);
  let protocol = $state('');
  let columns = $derived([
    { key: 'title', label: type === 'sonarr' ? t('act.col.series') : t('act.col.movie') },
    ...(type === 'sonarr' ? [{ key: 'episode', label: t('act.col.episode') }] : []),
    { key: 'sourceTitle', label: t('act.col.sourceTitle') },
    { key: 'languages', label: t('act.col.languages') },
    { key: 'quality', label: t('act.col.quality') },
    { key: 'formats', label: t('act.col.customFormats') },
    { key: 'indexer', label: t('act.col.indexer') },
    { key: 'date', label: t('act.col.date') },
  ]);
  let fields = $state(untrack(() => storedFields('blocklist', columns.map((c) => c.key), ['indexer'])));
  const on = (key: string) => fields.includes(key);

  async function load() {
    const mine = ++latest;
    try {
      const res = await request<{ records: BlocklistEntry[]; totalRecords: number }>('GET', blocklistPageUrl(base, page, sortKey, direction, protocol));
      if (mine !== latest) return;
      items = res.records;
      total = res.totalRecords;
      chosen = [];
      error = '';
      episodes = [];
      const path = type === 'sonarr' ? blocklistEpisodesUrl(base, res.records) : '';
      if (path) {
        const found = await request<Ep[]>('GET', path).catch(() => null);
        if (mine === latest) episodes = found;
      }
    } catch (e) {
      error = messageOf(e);
    }
  }

  function askRemove(ids: number[]) {
    removing = ids;
    open = true;
  }

  async function remove() {
    const c = blocklistRemove(base, $state.snapshot(removing));
    await request(c.method, c.path, c.body);
    toast(t('blocklist.removed', { count: removing.length }));
    if (items && removing.length === items.length && page > 1) page--;
    await load();
  }

  async function clearAll() {
    const ids = await blocklistAllIds((url) => request('GET', url), base);
    for (const call of blocklistClearCalls(base, ids)) await send(call);
    toast(t('blocklist.removed', { count: ids.length }));
    page = 1;
    await load();
  }

  function sortBy(key: string) {
    direction = key === sortKey && direction === 'ascending' ? 'descending' : 'ascending';
    sortKey = key;
    page = 1;
    void load();
  }

  let sort = $derived({ sort: sortKey, ascending: direction === 'ascending', onsort: sortBy });

  function toggle(id: number, on: boolean) {
    chosen = on ? [...chosen, id] : chosen.filter((x) => x !== id);
  }

  load();
</script>

<Toolbar
  label={t('menu.activity')}
  actions={[
    { label: t('act.removeSelected'), icon: 'close', danger: true, disabled: chosen.length === 0, onclick: () => askRemove(chosen) },
    { label: t('blocklist.clear'), icon: 'trash', danger: true, disabled: total === 0, onclick: () => (clearing = true) },
    { label: t('wanted.options'), icon: 'options', end: true, onclick: () => (optioning = true) },
  ]}
>
  <Menu label={t('wanted.filter')} icon="filter" iconly active={protocol !== ''}>
    {#each [['', t('log.all')], ['usenet', 'Usenet'], ['torrent', 'Torrent']] as [value, label] (value)}<MenuItem {label} on={protocol === value} onclick={() => ((protocol = value), (page = 1), load())} />{/each}
  </Menu>
</Toolbar>

{#if error}
  <Notice>{t('blocklist.failed', { error })}</Notice>
{:else if !items}
  <Skeleton rows={3} label={t('blocklist.loading')} />
{:else if items.length === 0}
  <Notice kind="info">{t('blocklist.empty')}</Notice>
{:else}
  <table class="list">
    <thead>
      <tr>
        <th><input type="checkbox" aria-label={t('act.selectAllShown')} checked={items.every((e) => chosen.includes(e.id))} onchange={(ev) => (chosen = ev.currentTarget.checked ? items!.map((e) => e.id) : [])} /></th>
        {#if on('title')}<SortHead label={type === 'sonarr' ? t('act.col.series') : t('act.col.movie')} by={sorts[1].key} {...sort} />{/if}
        {#if type === 'sonarr' && on('episode')}<th>{t('act.col.episode')}</th>{/if}
        {#if on('sourceTitle')}<SortHead label={t('act.col.sourceTitle')} by={'sourceTitle'} {...sort} />{/if}
        {#if on('languages')}<SortHead label={t('act.col.languages')} by={'languages'} {...sort} />{/if}
        {#if on('quality')}<SortHead label={t('act.col.quality')} by={'quality'} {...sort} />{/if}
        {#if on('formats')}<th>{t('act.col.customFormats')}</th>{/if}
        {#if on('indexer')}<SortHead label={t('act.col.indexer')} by={'indexer'} {...sort} />{/if}
        {#if on('date')}<SortHead label={t('act.col.date')} by={'date'} {...sort} />{/if}
        <OptionsHead onoptions={() => (optioning = true)} />
      </tr>
    </thead>
    <tbody>
      {#each items as e (e.id)}
        <tr>
          <td><input type="checkbox" aria-label={t('act.selectItem', { name: e.sourceTitle })} checked={chosen.includes(e.id)} onchange={(ev) => toggle(e.id, ev.currentTarget.checked)} /></td>
          {#if on('title')}<td data-label={type === 'sonarr' ? t('act.col.series') : t('act.col.movie')}>{#if blocklistRoute(type, instance.id, e)}<a class="link" href={hrefFor(blocklistRoute(type, instance.id, e)!)}>{blocklistTitle(e)}</a>{:else}{blocklistTitle(e)}{/if}</td>{/if}
          {#if type === 'sonarr' && on('episode')}<td data-label={t('act.col.episode')}>{episodes ? episodeLabel(e.episodeIds, episodes) : '?'}</td>{/if}
          {#if on('sourceTitle')}<td data-label={t('act.col.sourceTitle')} class="msg">{e.sourceTitle}{#if e.message}<br /><small class="dim">{e.message}</small>{/if}</td>{/if}
          {#if on('languages')}<td data-label={t('act.col.languages')}><span class="badge">{blocklistLanguages(e)}</span></td>{/if}
          {#if on('quality')}<td data-label={t('act.col.quality')}><span class="badge">{blocklistQuality(e)}</span></td>{/if}
          {#if on('formats')}<td data-label={t('act.col.customFormats')}>{blocklistFormats(e)}</td>{/if}
          {#if on('indexer')}<td data-label={t('act.col.indexer')}>{e.indexer ?? ''}</td>{/if}
          {#if on('date')}<td data-label={t('act.col.date')} title={whenText(e.date)}>{dayCell(e.date)}</td>{/if}
          <td class="acts">
            <button class="btn tool small ghost" aria-label={t('act.detailsOf', { name: e.sourceTitle })} title={t('diag.details')} onclick={() => { info = e; infoOpen = true; }}><Icon name="info" size={12} /></button>
            <button class="btn tool small ghost" aria-label={t('blocklist.removeItem', { name: e.sourceTitle })} title={t('act.remove')} onclick={() => askRemove([e.id])}><Icon name="close" size={12} /></button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
  <Pager {page} pages={Math.max(1, Math.ceil(total / 50))} {total} onpage={(to) => ((page = to), load())} />
{/if}

<FieldPicker bind:open={optioning} title={t('library.tableOptions')} options={columns} value={fields} onchange={(next) => (fields = keepFields('blocklist', next))} />

<ConfirmDialog bind:open title={t('blocklist.removeTitle')} label={t('act.remove')} danger onconfirm={remove}>
  <p>{clearText(instance.name || instance.id, removing.length)}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={clearing} title={t('blocklist.clearTitle')} label={t('blocklist.clearCount', { count: total })} danger onconfirm={clearAll}>
  <p>{clearText(instance.name || instance.id, total)}</p>
</ConfirmDialog>

<Dialog bind:open={infoOpen} title={t('blocklist.entry')} wide>
  <dl class="details">
    {#each info ? blocklistDetails(info) : [] as d}
      <dt>{d.label}</dt>
      <dd>{d.value}</dd>
    {/each}
  </dl>
  <div class="actions"><button class="btn primary" onclick={() => (infoOpen = false)}>{t('common.close')}</button></div>
</Dialog>

<style>
  .msg {
    overflow-wrap: anywhere;
  }

  .acts {
    white-space: nowrap;
  }

  .details {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--s2) var(--s3);
    margin: 0;
  }

  .details dt {
    color: var(--dim);
  }

  .details dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

</style>
