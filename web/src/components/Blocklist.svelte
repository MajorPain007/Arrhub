<script lang="ts">
  import { hrefFor } from '../lib/router.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import SortHead from './SortHead.svelte';
  import Toolbar from './Toolbar.svelte';
  import { send } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import { look } from '../lib/look.svelte.ts';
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
  import { segmentsOf } from '../lib/menu.ts';
  import { parseHash } from '../lib/router.ts';
  import { apiBase, blocklistRemove, whenText } from '../lib/system.ts';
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

  async function load() {
    const mine = ++latest;
    try {
      const res = await request<{ records: BlocklistEntry[]; totalRecords: number }>('GET', blocklistPageUrl(base, page, sortKey, direction));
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
  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));
</script>

<Toolbar
  label={t('menu.activity')}
  {segments}
  actions={[
    { label: t('act.refresh'), icon: 'refresh', onclick: () => void load() },
    { label: t('act.removeSelected'), icon: 'trash', danger: true, disabled: chosen.length === 0, onclick: () => askRemove(chosen) },
    { label: t('blocklist.clear'), icon: 'close', danger: true, disabled: total === 0, onclick: () => (clearing = true) },
  ]}
/>

<div class="bar tools">
  <h2>{t('menu.blocklist')}</h2>
  <label class="field inline"><span>{t('act.sortBy')}</span>
    <select class="input" value={sortKey} onchange={(e) => { sortKey = e.currentTarget.value; page = 1; void load(); }}>
      {#each sorts as o (o.key)}<option value={o.key}>{o.label}</option>{/each}
    </select>
  </label>
  <button class="btn small" aria-label={direction === 'ascending' ? t('act.sortDescending') : t('act.sortAscending')} onclick={() => sortBy(sortKey)}><Icon name="sort" size={16} />{direction === 'ascending' ? t('act.ascending') : t('act.descending')}</button>
</div>

{#if error}
  <Notice>{t('blocklist.failed', { error })}</Notice>
{:else if !items}
  <Skeleton rows={3} label={t('blocklist.loading')} />
{:else if items.length === 0}
  <p class="dim">{t('blocklist.empty')}</p>
{:else}
  <table class="list">
    <thead>
      <tr>
        <th><span class="sr">{t('act.select')}</span></th>
        <SortHead label={type === 'sonarr' ? t('act.col.series') : t('act.col.movie')} by={look.arr ? sorts[1].key : undefined} {...sort} />
        {#if type === 'sonarr'}<th>{t('act.col.episode')}</th>{/if}
        <SortHead label={t('act.col.sourceTitle')} by={look.arr ? 'sourceTitle' : undefined} {...sort} />
        <SortHead label={t('act.col.languages')} by={look.arr ? 'languages' : undefined} {...sort} />
        <SortHead label={t('act.col.quality')} by={look.arr ? 'quality' : undefined} {...sort} />
        <th>{t('act.col.customFormats')}</th>
        <SortHead label={t('act.col.indexer')} by={look.arr ? 'indexer' : undefined} {...sort} />
        <SortHead label={t('act.col.date')} by={look.arr ? 'date' : undefined} {...sort} />
        <th><span class="sr">{t('act.actions')}</span></th>
      </tr>
    </thead>
    <tbody>
      {#each items as e (e.id)}
        <tr>
          <td><input type="checkbox" aria-label={t('act.selectItem', { name: e.sourceTitle })} checked={chosen.includes(e.id)} onchange={(ev) => toggle(e.id, ev.currentTarget.checked)} /></td>
          <td data-label={type === 'sonarr' ? t('act.col.series') : t('act.col.movie')}>{#if blocklistRoute(type, instance.id, e)}<a class="link" href={hrefFor(blocklistRoute(type, instance.id, e)!)}>{blocklistTitle(e)}</a>{:else}{blocklistTitle(e)}{/if}</td>
          {#if type === 'sonarr'}<td data-label={t('act.col.episode')}>{episodes ? episodeLabel(e.episodeIds, episodes) : '?'}</td>{/if}
          <td data-label={t('act.col.sourceTitle')} class="msg">{e.sourceTitle}{#if e.message}<br /><small class="dim">{e.message}</small>{/if}</td>
          <td data-label={t('act.col.languages')}>{blocklistLanguages(e)}</td>
          <td data-label={t('act.col.quality')}>{blocklistQuality(e)}</td>
          <td data-label={t('act.col.customFormats')}>{blocklistFormats(e)}</td>
          <td data-label={t('act.col.indexer')}>{e.indexer ?? ''}</td>
          <td data-label={t('act.col.date')}>{whenText(e.date)}</td>
          <td class="acts">
            <button class="btn tool small ghost" aria-label={t('act.detailsOf', { name: e.sourceTitle })} title={t('diag.details')} onclick={() => { info = e; infoOpen = true; }}><Icon name="file" size={16} /></button>
            <button class="btn tool small ghost" aria-label={t('blocklist.removeItem', { name: e.sourceTitle })} title={t('act.remove')} onclick={() => askRemove([e.id])}><Icon name="trash" size={16} /></button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
  <div class="bar">
    <button class="btn small" disabled={page <= 1} onclick={() => ((page -= 1), load())}>{t('pager.newer')}</button>
    <span class="dim">{t('pager.page', { page, pages: Math.max(1, Math.ceil(total / 50)) })}</span>
    <button class="btn small" disabled={page * 50 >= total} onclick={() => ((page += 1), load())}>{t('pager.older')}</button>
  </div>
{/if}

<ConfirmDialog bind:open title={t('blocklist.removeTitle')} label={t('act.remove')} danger onconfirm={remove}>
  <p>{clearText(instance.name || instance.id, removing.length)}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={clearing} title={t('blocklist.clearTitle')} label={t('blocklist.clearCount', { count: total })} danger onconfirm={clearAll}>
  <p>{clearText(instance.name || instance.id, total)}</p>
</ConfirmDialog>

<Dialog bind:open={infoOpen} title={t('blocklist.entry')} wide>
  <dl class="details">
    {#each info ? blocklistDetails(info) : [] as d (d.label)}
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

  .inline {
    flex-direction: row;
    align-items: center;
    gap: var(--s2);
    margin: 0;
  }

  .bar .btn {
    min-height: var(--tap);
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

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
