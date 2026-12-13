<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { configCall, listOf, nzbPriorities, processing, sabRun, sabWeb, scriptsCall, setConfigCall, unwrapConfig } from '../lib/sab.ts';
  import { addFeed, clearDownloaded, deleteFeed, deleteFilterCall, downloadItem, feedCall, feedDefaults, feedsOf, filterCall, filterTypes, forceDownload, moveOf, newFilter, nextScanOf, readFeed, resultsPage, rssNowCall, type RssFeed, type RssFilter, type RssItem } from '../lib/sabrss.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance }: { instance: string } = $props();
  let feeds = $state<RssFeed[] | null>(null);
  let categories = $state<string[]>([]);
  let scripts = $state<string[]>([]);
  let rate = $state<number | null>(null);
  let next = $state('');
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let adding = $state({ enable: true, name: '', uri: '' });
  let current = $state('');
  let feed = $derived(feeds?.find((f) => f.name === current));
  let defaults = $state({ cat: 'Default', pp: '', script: 'Default', priority: '-100' });
  let rows = $state<(RssFilter & { order: number | null })[]>([]);
  let results = $state<{ error: string; matched: RssItem[]; unmatched: RssItem[]; downloaded: RssItem[] } | null>(null);
  let resultsError = $state('');
  let tab = $state<'matched' | 'unmatched' | 'downloaded'>('matched');
  let editing = $state<RssFeed | null>(null);
  let editOpen = $state(false);
  let editUri = $state('');
  let removing = $state('');
  let removeOpen = $state(false);
  let clearOpen = $state(false);
  let forceOpen = $state(false);
  let catChoices = $derived(['Default', ...categories.filter((c) => c !== '*')]);
  let scriptChoices = $derived(['Default', 'None', ...scripts.filter((s) => s !== 'None')]);
  const tabs = [['matched', 'Matched'], ['unmatched', 'Not Matched'], ['downloaded', 'Downloaded']] as const;

  async function load() {
    try {
      const config = unwrapConfig(await sabRun(configCall(instance)));
      feeds = feedsOf({ config });
      categories = listOf({ config }, 'categories').map((c) => String(c.name ?? ''));
      rate = config.misc?.rss_rate == null ? null : Number(config.misc.rss_rate);
      adding.name ||= nextName();
      error = '';
      if (feed) fill(feed);
    } catch (e) {
      error = messageOf(e);
    }
    sabWeb(instance, 'config/rss/').then((html) => (next = nextScanOf(html)), () => (next = ''));
  }

  load();
  $effect(() => {
    request<{ scripts?: string[] }>('GET', scriptsCall(instance).path).then((a) => (scripts = a.scripts ?? []), () => {});
  });

  function nextName() {
    let n = 1;
    while (feeds?.some((f) => f.name === `Feed${n}`)) n++;
    return `Feed${n}`;
  }

  function fill(f: RssFeed) {
    defaults = { cat: f.cat || 'Default', pp: f.pp, script: f.script || 'Default', priority: f.priority };
    rows = [{ ...newFilter(), order: null }, ...f.filters.map((x, i) => ({ ...x, order: i }))];
  }

  async function act(work: () => Promise<unknown>, done: string) {
    busy = true;
    message = '';
    try {
      await work();
      toast(done);
      await load();
      return true;
    } catch (e) {
      message = messageOf(e);
      return false;
    } finally {
      busy = false;
    }
  }

  async function loadResults() {
    resultsError = '';
    try {
      results = await resultsPage(instance, current);
    } catch (e) {
      results = null;
      resultsError = messageOf(e);
    }
  }

  function open(name: string) {
    current = name;
    results = null;
    tab = 'matched';
    fill(feed!);
    loadResults();
  }

  async function add() {
    const name = adding.name.trim();
    if (feeds?.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
      message = `A feed named ${name} exists already, choose another name.`;
      return;
    }
    if (await act(() => addFeed(instance, name, adding.uri.trim(), adding.enable), `Feed ${name} added`)) {
      adding = { enable: true, name: nextName(), uri: '' };
      open(name);
    }
  }

  const toggle = (f: RssFeed) => act(() => sabRun(feedCall(instance, f.name, [['enable', f.enable ? '0' : '1']])), `Feed ${f.name} ${f.enable ? 'disabled' : 'enabled'}`);

  async function saveUri() {
    const f = editing!;
    if (await act(() => sabRun(feedCall(instance, f.name, [['uri', editUri.trim()]])), `Feed ${f.name} saved`)) editOpen = false;
  }

  async function remove() {
    const name = removing;
    await act(() => deleteFeed(instance, name), `Feed ${name} deleted`);
    if (current === name) current = '';
  }

  async function read(name: string) {
    const ok = await act(() => readFeed(instance, name), `Feed ${name} read`);
    if (ok && current) await loadResults();
    return ok;
  }

  const saveRate = () => act(() => sabRun(setConfigCall(instance, { section: 'misc', key: 'rss_rate', value: String(rate) })), 'RSS checking interval saved');

  const readAll = () => act(() => sabRun(rssNowCall(instance)), 'All feeds are being read');

  const saveDefaults = () => act(() => sabRun(feedCall(instance, current, feedDefaults(defaults))), 'Feed defaults saved').then(loadResults);

  async function saveFilter(i: number) {
    const f = feed!;
    const row = rows[i];
    const index = i === 0 ? f.filters.length : i - 1;
    const move = moveOf(row.order, index);
    await act(async () => {
      await sabRun(filterCall(instance, f, index, row, move));
      await sabRun(feedCall(instance, f.name, feedDefaults(f)));
    }, i === 0 ? 'Filter added' : 'Filter saved');
    await loadResults();
  }

  async function removeFilter(i: number) {
    await act(() => sabRun(deleteFilterCall(instance, current, i - 1)), 'Filter deleted');
    await loadResults();
  }

  const pageAction = (work: () => Promise<void>, done: string) => act(work, done).then(loadResults);

  const download = (item: RssItem) => pageAction(() => downloadItem(instance, current, item), `${item.title} sent to the queue`);
</script>

{#if current && feed}
  <div class="bar">
    <h2><button class="link" onclick={() => ((current = ''), (message = ''))}>RSS</button> › {feed.name}</h2>
  </div>

  {#if message}<Notice>{message}</Notice>{/if}
  {#if results?.error}<Notice>{results.error}</Notice>{/if}

  <h3>Feed defaults</h3>
  <div class="row">
    <label class="field"><span>Category</span>
      <select class="input" bind:value={defaults.cat}>
        {#if !catChoices.includes(defaults.cat)}<option value={defaults.cat}>{defaults.cat}</option>{/if}
        {#each catChoices as c (c)}<option value={c}>{c}</option>{/each}
      </select>
    </label>
    <label class="field"><span>Priority</span>
      <select class="input" bind:value={defaults.priority}>{#each nzbPriorities as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select>
    </label>
    <label class="field"><span>Processing</span>
      <select class="input" bind:value={defaults.pp}>{#each processing as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select>
    </label>
    <label class="field"><span>Script</span>
      <select class="input" bind:value={defaults.script}>
        {#if !scriptChoices.includes(defaults.script)}<option value={defaults.script}>{defaults.script}</option>{/if}
        {#each scriptChoices as s (s)}<option value={s}>{s}</option>{/each}
      </select>
    </label>
    <button class="btn" disabled={busy} onclick={saveDefaults}>Save</button>
  </div>

  <h3>Filters</h3>
  <div class="wide">
    <table class="list filters">
      <thead><tr><th>Enabled</th><th>Order</th><th>Type</th><th>Filter</th><th>Category</th><th>Priority</th><th>Processing</th><th>Script</th><th class="end"><span class="sr">Actions</span></th></tr></thead>
      <tbody>
        {#each rows as r, i (i)}
          <tr class:new={i === 0}>
            <td data-label="Enabled"><input type="checkbox" aria-label="Enabled" bind:checked={r.enabled} /></td>
            <td data-label="Order"><input class="input order" type="number" min="0" aria-label="Order" bind:value={r.order} /></td>
            <td data-label="Type"><select class="input" aria-label="Type" bind:value={r.type}>{#each filterTypes as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select></td>
            <td data-label="Filter"><input class="input" aria-label="Filter" autocomplete="off" spellcheck="false" placeholder={i === 0 ? 'New filter' : ''} bind:value={r.text} /></td>
            <td data-label="Category">
              <select class="input" aria-label="Category" bind:value={r.cat}>
                {#if !catChoices.includes(r.cat)}<option value={r.cat}>{r.cat}</option>{/if}
                {#each catChoices as c (c)}<option value={c}>{c}</option>{/each}
              </select>
            </td>
            <td data-label="Priority"><select class="input" aria-label="Priority" bind:value={r.priority}>{#each nzbPriorities as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select></td>
            <td data-label="Processing"><select class="input" aria-label="Processing" bind:value={r.pp}>{#each processing as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select></td>
            <td data-label="Script">
              <select class="input" aria-label="Script" bind:value={r.script}>
                {#if !scriptChoices.includes(r.script)}<option value={r.script}>{r.script}</option>{/if}
                {#each scriptChoices as s (s)}<option value={s}>{s}</option>{/each}
              </select>
            </td>
            <td class="end">
              <button class="btn small" disabled={busy || !r.text.trim()} onclick={() => saveFilter(i)}>{i === 0 ? 'Add' : 'Save'}</button>
              {#if i > 0}<button class="btn small danger" disabled={busy} onclick={() => removeFilter(i)}>Delete</button>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <div class="row">
    <button class="btn" disabled={busy} onclick={() => read(feed!.name)}>Read Feed</button>
    <button class="btn" disabled={busy} onclick={() => (forceOpen = true)}>Force Download</button>
    <button class="btn" disabled={busy} onclick={() => (clearOpen = true)}>Clear Downloaded</button>
  </div>

  {#if resultsError}
    <Notice kind="info">The results could not be loaded: {resultsError}</Notice>
  {:else if !results}
    <Skeleton rows={3} label="Loading results…" />
  {:else}
    <div class="tabs" role="tablist" aria-label="Results">
      {#each tabs as [key, label] (key)}
        <button class="btn ghost" role="tab" aria-selected={tab === key} onclick={() => (tab = key)}>{label} <span class="badge">{results[key].length}</span></button>
      {/each}
    </div>
    {#if results[tab].length === 0}
      <p class="dim">None</p>
    {:else}
      <table class="list">
        <thead><tr><th>{tab === 'downloaded' ? 'Added' : 'Download'}</th><th>Filter</th><th>Size</th><th>Title</th><th>Category</th><th>Age</th><th>Source</th></tr></thead>
        <tbody>
          {#each results[tab] as item, i (i)}
            <tr>
              <td data-label={tab === 'downloaded' ? 'Added' : 'Download'}>
                {#if tab === 'downloaded'}{item.added}{:else}<button class="btn small" disabled={busy} onclick={() => download(item)}>Download</button>{/if}
              </td>
              <td data-label="Filter">{item.rule}</td>
              <td data-label="Size">{item.size}</td>
              <td data-label="Title" class="title">{item.title}</td>
              <td data-label="Category">{item.cat}</td>
              <td data-label="Age">{item.age}</td>
              <td data-label="Source">{item.source}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
{:else}
  <div class="bar"><h2>RSS</h2></div>
  <p class="dim">SABnzbd reads the feeds and sends every result that passes the filters to the queue.</p>

  {#if message}<Notice>{message}</Notice>{/if}
  {#if error}
    <Notice>RSS could not be loaded: {error}</Notice>
  {:else if !feeds}
    <Skeleton rows={3} label="Loading RSS…" />
  {:else}
    <form class="row" onsubmit={(e) => (e.preventDefault(), add())} novalidate>
      <label class="check"><input type="checkbox" bind:checked={adding.enable} /> Enable</label>
      <label class="field"><span>Name</span><input class="input" autocomplete="off" bind:value={adding.name} /></label>
      <label class="field grow"><span>Feed URLs</span><input class="input" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Separate multiple URLs with a comma" bind:value={adding.uri} /></label>
      <button class="btn primary" disabled={busy || !adding.name.trim() || !adding.uri.trim()}>Add</button>
    </form>

    {#if feeds.length === 0}
      <p class="dim">No feeds yet.</p>
    {:else}
      <table class="list">
        <thead><tr><th>Enabled</th><th>Feed</th><th>URL</th><th class="end"><span class="sr">Actions</span></th></tr></thead>
        <tbody>
          {#each feeds as f (f.name)}
            <tr>
              <td data-label="Enabled"><input type="checkbox" aria-label="Read {f.name} automatically" checked={f.enable} disabled={busy} onchange={() => toggle(f)} /></td>
              <td data-label="Feed"><button class="link" onclick={() => open(f.name)}>{f.name}</button></td>
              <td data-label="URL" class="title">{f.uris.join(', ')}</td>
              <td class="end">
                <button class="btn small" disabled={busy} onclick={async () => (await read(f.name)) && open(f.name)}>Read Feed</button>
                <button class="btn small" onclick={() => ((editing = f), (editUri = ''), (editOpen = true))}>Edit</button>
                <button class="btn small danger" onclick={() => ((removing = f.name), (removeOpen = true))}>Delete</button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
      <div class="row"><button class="btn" disabled={busy} onclick={readAll}>Read All Feeds Now</button></div>
    {/if}

    <form class="row" onsubmit={(e) => (e.preventDefault(), saveRate())} novalidate>
      <label class="field"><span>RSS checking interval</span><input class="input" type="number" min="15" max="1440" bind:value={rate} /></label>
      <button class="btn" disabled={busy || rate == null}>Save</button>
      {#if next}<span class="dim">Next scan at {next}</span>{/if}
    </form>
    <small class="dim">In minutes, at least 15. Not active when you use the Scheduler.</small>
  {/if}
{/if}

<Dialog bind:open={editOpen} title="Edit {editing?.name ?? ''}" {busy}>
  <form onsubmit={(e) => (e.preventDefault(), saveUri())} novalidate>
    <div class="field">
      <label for="rss-uri">Feed URLs</label>
      <input id="rss-uri" class="input" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Saved, type to replace" bind:value={editUri} />
      <small class="dim">Saved: {editing?.uris.join(', ')}. Separate multiple URLs with a comma.</small>
    </div>
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={() => (editOpen = false)}>Cancel</button>
      <button class="btn primary" disabled={busy || !editUri.trim()}>Save</button>
    </div>
  </form>
</Dialog>

<ConfirmDialog bind:open={removeOpen} title="Delete {removing}?" label="Delete" danger onconfirm={remove}>
  <p>The feed, its filters and its results are removed from SABnzbd.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={forceOpen} title="Force download?" label="Force Download" danger onconfirm={() => pageAction(() => forceDownload(instance, current), 'Matching results sent to the queue')}>
  <p>SABnzbd reads {current} and sends every matched result to the queue, also those it downloaded before.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={clearOpen} title="Clear downloaded?" label="Clear Downloaded" danger onconfirm={() => pageAction(() => clearDownloaded(instance, current), 'Downloaded list cleared')}>
  <p>SABnzbd forgets which results of {current} it downloaded. They can match again on the next read.</p>
</ConfirmDialog>

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--s2) var(--s3);
    margin: var(--s3) 0;
  }

  .row .field {
    display: grid;
    gap: var(--s1);
    margin: 0;
  }

  .grow {
    flex: 1 1 260px;
  }

  h3 {
    margin: var(--s4) 0 var(--s2);
    font-size: var(--fs-m);
  }

  .wide {
    overflow-x: auto;
  }

  .filters .input {
    min-width: 6em;
  }

  .filters .order {
    width: 4.5em;
    min-width: 0;
  }

  .new td {
    background: var(--panel2);
  }

  .link {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .link:hover {
    color: var(--acc-hover);
    text-decoration: underline;
  }

  .title {
    overflow-wrap: anywhere;
  }

  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin: var(--s3) 0;
    border-bottom: 1px solid var(--line2);
  }

  .tabs [aria-selected='true'] {
    color: var(--acc);
    box-shadow: inset 0 -2px var(--acc);
  }
</style>
