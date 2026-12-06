<script lang="ts">
  import { hrefFor } from '../lib/router.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import Toolbar from './Toolbar.svelte';
  import { send } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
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
    toast(`${removing.length} removed from the blocklist`);
    if (items && removing.length === items.length && page > 1) page--;
    await load();
  }

  async function clearAll() {
    const ids = await blocklistAllIds((url) => request('GET', url), base);
    for (const call of blocklistClearCalls(base, ids)) await send(call);
    toast(`${ids.length} removed from the blocklist`);
    page = 1;
    await load();
  }

  function sortBy(key: string) {
    direction = key === sortKey && direction === 'ascending' ? 'descending' : 'ascending';
    sortKey = key;
    page = 1;
    void load();
  }

  function toggle(id: number, on: boolean) {
    chosen = on ? [...chosen, id] : chosen.filter((x) => x !== id);
  }

  load();
  let segments = $derived(segmentsOf(instance.type, parseHash(location.hash), instance.id));
</script>

<Toolbar
  label="Activity"
  {segments}
  actions={[
    { label: 'Refresh', icon: 'refresh', onclick: () => void load() },
    { label: 'Remove Selected', icon: 'trash', danger: true, disabled: chosen.length === 0, onclick: () => askRemove(chosen) },
    { label: 'Clear', icon: 'close', danger: true, disabled: total === 0, onclick: () => (clearing = true) },
  ]}
/>

<div class="bar">
  <h2>Blocklist</h2>
  <label class="field inline"><span>Sort by</span>
    <select class="input" value={sortKey} onchange={(e) => { sortKey = e.currentTarget.value; page = 1; void load(); }}>
      {#each sorts as o (o.key)}<option value={o.key}>{o.label}</option>{/each}
    </select>
  </label>
  <button class="btn small" aria-label="Sort {direction === 'ascending' ? 'descending' : 'ascending'}" onclick={() => sortBy(sortKey)}><Icon name="sort" size={16} />{direction === 'ascending' ? 'Ascending' : 'Descending'}</button>
</div>

{#if error}
  <Notice>The blocklist could not be loaded: {error}</Notice>
{:else if !items}
  <Skeleton rows={3} label="Loading the blocklist…" />
{:else if items.length === 0}
  <p class="dim">The blocklist is empty.</p>
{:else}
  <table class="list">
    <thead>
      <tr>
        <th><span class="sr">Select</span></th>
        <th>{type === 'sonarr' ? 'Series' : 'Movie'}</th>
        {#if type === 'sonarr'}<th>Episode</th>{/if}
        <th>Source Title</th>
        <th>Languages</th>
        <th>Quality</th>
        <th>Custom Formats</th>
        <th>Indexer</th>
        <th>Date</th>
        <th><span class="sr">Actions</span></th>
      </tr>
    </thead>
    <tbody>
      {#each items as e (e.id)}
        <tr>
          <td><input type="checkbox" aria-label="Select {e.sourceTitle}" checked={chosen.includes(e.id)} onchange={(ev) => toggle(e.id, ev.currentTarget.checked)} /></td>
          <td data-label={type === 'sonarr' ? 'Series' : 'Movie'}>{#if blocklistRoute(type, instance.id, e)}<a class="link" href={hrefFor(blocklistRoute(type, instance.id, e)!)}>{blocklistTitle(e)}</a>{:else}{blocklistTitle(e)}{/if}</td>
          {#if type === 'sonarr'}<td data-label="Episode">{episodes ? episodeLabel(e.episodeIds, episodes) : '?'}</td>{/if}
          <td data-label="Source Title" class="msg">{e.sourceTitle}{#if e.message}<br /><small class="dim">{e.message}</small>{/if}</td>
          <td data-label="Languages">{blocklistLanguages(e)}</td>
          <td data-label="Quality">{blocklistQuality(e)}</td>
          <td data-label="Custom Formats">{blocklistFormats(e)}</td>
          <td data-label="Indexer">{e.indexer ?? ''}</td>
          <td data-label="Date">{whenText(e.date)}</td>
          <td class="acts">
            <button class="btn tool small ghost" aria-label="Details of {e.sourceTitle}" title="Details" onclick={() => { info = e; infoOpen = true; }}><Icon name="file" size={16} /></button>
            <button class="btn tool small ghost" aria-label="Remove {e.sourceTitle} from the blocklist" title="Remove" onclick={() => askRemove([e.id])}><Icon name="trash" size={16} /></button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
  <div class="bar">
    <button class="btn small" disabled={page <= 1} onclick={() => ((page -= 1), load())}>Newer</button>
    <span class="dim">Page {page} of {Math.max(1, Math.ceil(total / 50))}</span>
    <button class="btn small" disabled={page * 50 >= total} onclick={() => ((page += 1), load())}>Older</button>
  </div>
{/if}

<ConfirmDialog bind:open title="Remove from the blocklist?" label="Remove" danger onconfirm={remove}>
  <p>{removing.length} {removing.length === 1 ? 'release is' : 'releases are'} removed from the blocklist of {instance.name || instance.id} and may be grabbed again.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={clearing} title="Clear the blocklist?" label="Clear {total}" danger onconfirm={clearAll}>
  <p>{clearText(instance.name || instance.id, total)}</p>
</ConfirmDialog>

<Dialog bind:open={infoOpen} title="Blocklist entry" wide>
  <dl class="details">
    {#each info ? blocklistDetails(info) : [] as d (d.label)}
      <dt>{d.label}</dt>
      <dd>{d.value}</dd>
    {/each}
  </dl>
  <div class="actions"><button class="btn primary" onclick={() => (infoOpen = false)}>Close</button></div>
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
