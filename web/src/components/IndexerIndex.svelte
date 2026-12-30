<script lang="ts">
  import BulkBar from './BulkBar.svelte';
  import Dialog from './Dialog.svelte';
  import FieldPicker from './FieldPicker.svelte';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import MenuItem from './MenuItem.svelte';
  import SortHead from './SortHead.svelte';
  import Toolbar from './Toolbar.svelte';
  import { picker } from '../lib/picker.ts';
  import { t, type Key } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { capabilityRows, indexerColumns, indexerRows, sortIndexers, statesOf, type IndexerLists, type IndexerRow, type IndexerSort } from '../lib/prowlarr.ts';
  import type { Provider } from '../lib/providers.ts';
  import { dayCell } from '../lib/system.ts';
  import { keepFields, storedFields } from '../lib/tablefields.ts';
  import { safeLink } from '../lib/url.ts';

  type Props = {
    instance: Instance;
    label: string;
    items: Provider[] | null;
    lists: IndexerLists;
    syncing: boolean;
    testing: boolean;
    onadd: () => void;
    onsync: () => void;
    ontest: () => void;
    onedit: (p: Provider) => void;
    onclone: (p: Provider) => void;
    onremove: (p: Provider) => void;
    onbulk: (what: 'edit' | 'tags' | 'delete', ids: number[]) => void;
  };
  let { instance, label, items, lists, syncing, testing, onadd, onsync, ontest, onedit, onclone, onremove, onbulk }: Props = $props();

  let columns = $derived(indexerColumns());
  let fields = $state(storedFields('indexers', indexerColumns().map((c) => c.key), ['id']));
  let optioning = $state(false);
  let selecting = $state(false);
  const pick = picker<number>();
  let picked = $state<number[]>([]);
  let sort = $state<IndexerSort>('name');
  let ascending = $state(true);
  let info = $state<IndexerRow | null>(null);
  let infoOpen = $state(false);
  let tab = $state<'details' | 'categories'>('details');

  let term = $state('');
  let rows = $derived(sortIndexers(indexerRows(items ?? [], lists), sort, ascending).filter((r) => r.name.toLowerCase().includes(term.trim().toLowerCase())));
  let ids = $derived(rows.map((r) => r.id));
  let chosen = $derived(ids.filter((id) => picked.includes(id)));
  let all = $derived(ids.length > 0 && chosen.length === ids.length);
  let shown = $derived(columns.filter((c) => fields.includes(c.key)));
  let site = $derived(safeLink(info?.site ?? ''));

  const by = (key: string) => {
    ascending = sort !== key || !ascending;
    sort = key as IndexerSort;
  };

  function open(r: IndexerRow) {
    info = r;
    tab = 'details';
    infoOpen = true;
  }

  function act(run: (p: Provider) => void) {
    infoOpen = false;
    run(info!.provider);
  }
</script>

<Toolbar
  {label}
  actions={[
    { label: t('prowlarr.addIndexer'), icon: 'plus', group: 0, onclick: onadd },
    { label: t('prov.syncApps'), icon: 'refresh', group: 1, disabled: syncing || !items?.length, onclick: onsync },
    { label: t('prov.testAllIndexers'), icon: 'test', group: 1, disabled: testing || !items?.length, onclick: ontest },
    { label: selecting ? t('library.stopSelecting') : t('prov.selectIndexers'), icon: selecting ? 'stop' : 'check', group: 2, disabled: !items?.length, onclick: () => ((selecting = !selecting), (picked = [])) },
    ...(selecting ? [{ label: all ? t('library.unselectAll') : t('library.selectAll'), icon: all ? ('selectAll' as const) : ('square' as const), group: 2, onclick: () => (picked = all ? [] : ids) }] : []),
    { label: t('wanted.options'), icon: 'options', end: true, onclick: () => (optioning = true) },
  ]}
>
  <Menu label={t('library.sort')} icon="sort" iconly>
    {#each ['state', 'name', 'added', 'profile', 'priority', 'protocol', 'privacy'] as const as key (key)}
      <MenuItem label={t(`prowlarr.sort.${key}`)} on={sort === key} order={ascending ? 'asc' : 'desc'} onclick={() => by(key)} />
    {/each}
  </Menu>
  <Menu label={t('wanted.filter')} icon="filter" iconly active={term !== ''}>
    <input class="input" type="search" placeholder={t('prowlarr.searchDefinitions')} aria-label={t('prowlarr.searchDefinitions')} bind:value={term} />
  </Menu>
</Toolbar>

{#if items?.length === 0}
  <div class="first"><p>{t('prowlarr.noIndexers')}</p><button class="btn primary" onclick={onadd}>{t('prowlarr.addNew')}</button></div>
{:else if items}
  <div class="scrollx">
    <table class="list">
      <thead>
        <tr>
          {#if selecting}<th class="check-col"><input type="checkbox" aria-label={t('library.selectAll')} checked={all} onchange={() => (picked = all ? [] : ids)} /></th>{/if}
          <th class="state"><span class="sr">{t('prowlarr.sort.state')}</span></th>
          {#each shown as c (c.key)}<SortHead label={c.label} by={c.key === 'categories' ? undefined : c.key} {sort} {ascending} onsort={by} />{/each}
          <th class="end"><span class="sr">{t('arr.actions')}</span></th>
        </tr>
      </thead>
      <tbody>
        {#each rows as r (r.id)}
          <tr>
            {#if selecting}<td class="check-col"><input type="checkbox" aria-label={t('arr.selectName', { name: r.name })} checked={picked.includes(r.id)} onclick={(e) => (picked = pick(picked, rows.map((x) => x.id), r.id, e.shiftKey))} /></td>{/if}
            <td class="state {r.state}" title={r.until || t(`prowlarr.state.${r.state}`)}><Icon name={r.state === 'redirected' ? 'redirect' : r.state === 'enabled' ? 'check' : r.state === 'disabled' ? 'excluded' : 'error'} size={14} /></td>
            {#each shown as c (c.key)}
              <td data-label={c.label} class={c.key}>
                {#if c.key === 'name'}<button type="button" class="btn linkish plain" onclick={() => open(r)}>{r.name}</button>
                {:else if c.key === 'protocol'}<span class="badge {r.protocol}">{r.protocol === 'usenet' ? 'nzb' : r.protocol}</span>
                {:else if c.key === 'privacy'}<span class="badge {r.privacyTone}">{r.privacy}</span>
                {:else if c.key === 'categories'}{#each r.categories as name (name)}<span class="badge category">{name}</span>{/each}
                {:else if c.key === 'added'}{dayCell(r.added)}
                {:else}{r[c.key]}{/if}
              </td>
            {/each}
            <td class="end">
              <button class="btn ghost row" title={t('prowlarr.info')} aria-label="{t('prowlarr.info')} {r.name}" onclick={() => open(r)}><Icon name="info" size={12} /></button>
              <button class="btn ghost row" title={t('common.edit')} aria-label={t('arr.editName', { title: r.name })} onclick={() => onedit(r.provider)}><Icon name="edit" size={12} /></button>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <div class="below">
    <ul>
      {#each statesOf as s (s)}<li><span class="swatch {s}"></span>{t(`prowlarr.state.${s}`)}</li>{/each}
    </ul>
    <dl>
      <dt>{t('psearch.indexers')}</dt><dd>{rows.length}</dd>
      <dt>{t('prowlarr.state.enabled')}</dt><dd>{rows.filter((r) => r.state !== 'disabled').length}</dd>
    </dl>
    <dl>
      {#each ['torrent', 'usenet'] as const as p (p)}<dt>{t(`prowlarr.protocol.${p}`)}</dt><dd>{rows.filter((r) => r.protocol === p).length}</dd>{/each}
    </dl>
  </div>
{/if}

{#if selecting}
  <BulkBar label={t('prov.selectIndexers')}>
    <button class="btn" disabled={!chosen.length} onclick={() => onbulk('edit', chosen)}>{t('common.edit')}</button>
    <button class="btn" disabled={!chosen.length} onclick={() => onbulk('tags', chosen)}>{t('prowlarr.setTags')}</button>
    <button class="btn danger apart" disabled={!chosen.length} onclick={() => onbulk('delete', chosen)}>{t('common.delete')}</button>
    <strong>{t('prowlarr.selected', { count: chosen.length })}</strong>
  </BulkBar>
{/if}

<FieldPicker bind:open={optioning} title={t('library.tableOptions')} options={[...columns]} value={fields} onchange={(next) => (fields = keepFields('indexers', next))} />

<Dialog bind:open={infoOpen} title={info?.name ?? ''}>
  {#if info}
    <div class="tabs">
      <button type="button" class="btn" aria-pressed={tab === 'details'} onclick={() => (tab = 'details')}>{t('ihist.details')}</button>
      <button type="button" class="btn" aria-pressed={tab === 'categories'} onclick={() => (tab = 'categories')}>{t('psearch.categories')}</button>
    </div>
    {#if tab === 'details'}
      <h3>{t('prowlarr.details')}</h3>
      <dl class="facts">
        <dt>ID</dt><dd>{info.id}</dd>
        <dt>{t('prowlarr.description')}</dt><dd>{info.provider.description || '-'}</dd>
        <dt>{t('prowlarr.encoding')}</dt><dd>{info.provider.encoding || '-'}</dd>
        <dt>{t('prowlarr.language')}</dt><dd>{info.provider.language || '-'}</dd>
        <dt>{t('prowlarr.privacy')}</dt><dd><span class="badge {info.privacyTone}">{info.privacy}</span></dd>
        <dt>{t('prowlarr.site')}</dt><dd>{#if site}<a class="link" href={site} target="_blank" rel="noopener noreferrer">{info.site}</a>{:else}-{/if}</dd>
        <dt>{t(info.protocol === 'usenet' ? 'prowlarr.newznabUrl' : 'prowlarr.torznabUrl')}</dt><dd>{instance.url}/{info.id}/api</dd>
      </dl>
      <h3>{t('prowlarr.capabilities')}</h3>
      <dl class="facts">
        {#each capabilityRows(info.provider) as c (c.key)}
          <dt>{t(`prowlarr.can.${c.key}` as Key)}</dt>
          <dd>{#if c.text}{c.text}{:else}{#each c.values as v (v)}<span class="badge info">{v}</span>{:else}{t('prowlarr.unsupported')}{/each}{/if}</dd>
        {/each}
      </dl>
    {:else}
      <table class="list">
        <thead><tr><th>ID</th><th>{t('common.name')}</th></tr></thead>
        <tbody>
          {#each info.tree as c (c)}<tr><td data-label="ID">{c.id}</td><td data-label={t('common.name')} class:sub={c.sub}>{c.name}</td></tr>{/each}
        </tbody>
      </table>
    {/if}
  {/if}
  <div class="actions">
    <span class="left"><button class="btn danger" onclick={() => act(onremove)}>{t('common.delete')}</button> <button class="btn" onclick={() => act(onclone)}>{t('prowlarr.clone')}</button></span>
    <button class="btn" onclick={() => act(onedit)}>{t('common.edit')}</button>
    <button class="btn" onclick={() => (infoOpen = false)}>{t('common.close')}</button>
  </div>
</Dialog>

<style>
  .first {
    margin-top: 27px;
    font-size: 20px;
    text-align: center;
  }

  .first p {
    margin: 0 0 47px;
  }

  .scrollx {
    overflow-x: auto;
  }

  .state {
    width: 60px;
  }

  .enabled {
    color: var(--ok);
  }

  .redirected {
    color: var(--acc);
  }

  .disabled {
    color: var(--dim);
  }

  .failing {
    color: var(--err);
  }

  .below {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 120px;
    margin-top: 20px;
    font-size: 12px;
  }

  ul {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .swatch {
    width: 30px;
    height: 16px;
    border-radius: 4px;
    background: currentColor;
  }

  dl {
    display: grid;
    grid-template-columns: max-content max-content;
    gap: 4px 20px;
    align-content: start;
    margin: 0;
  }

  dt {
    font-weight: 700;
    text-align: right;
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .facts {
    grid-template-columns: 160px 1fr;
    margin-bottom: 20px;
  }

  .tabs {
    display: flex;
    margin-bottom: 20px;
  }

  .apart {
    margin-left: 40px;
  }

  .sub {
    padding-left: 30px;
  }

  @media (min-width: 769px) {
    .scrollx table {
      min-width: 1130px;
      table-layout: fixed;
    }

    .categories {
      width: 350px;
    }
  }
</style>
