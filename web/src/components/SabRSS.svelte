<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { choiceName, configCall, listOf, nzbPriorities, processing, sabDefault, sabNone, sabRun, sabWeb, scriptsCall, setConfigCall, unwrapConfig } from '../lib/sab.ts';
  import { addFeed, clearDownloaded, deleteFeed, deleteFilterCall, downloadItem, feedCall, feedDefaults, feedEditFields, feedsOf, filterKey, filterCall, filterTypes, forceDownload, moveOf, newFilter, nextScanOf, readFeed, resultsPage, rssNowCall, type RssFeed, type RssFilter, type RssItem } from '../lib/sabrss.ts';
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
  let defaults = $state({ cat: sabDefault, pp: '', script: sabDefault, priority: '-100' });
  let rows = $state<(RssFilter & { order: number | null; saved: string })[]>([]);
  let savedDefaults = '';
  let results = $state<{ error: string; matched: RssItem[]; unmatched: RssItem[]; downloaded: RssItem[] } | null>(null);
  let resultsError = $state('');
  let tab = $state<'matched' | 'unmatched' | 'downloaded'>('matched');
  let editing = $state<RssFeed | null>(null);
  let editOpen = $state(false);
  let editUri = $state('');
  let editFetch = $state(false);
  let removing = $state('');
  let removeOpen = $state(false);
  let clearOpen = $state(false);
  let forceOpen = $state(false);
  let catChoices = $derived([sabDefault, ...categories.filter((c) => c !== '*')]);
  let scriptChoices = $derived([sabDefault, sabNone, ...scripts.filter((s) => s !== sabNone)]);
  const tabs = ['matched', 'unmatched', 'downloaded'] as const;

  async function load() {
    try {
      const config = unwrapConfig(await sabRun(configCall(instance)));
      feeds = feedsOf({ config });
      categories = listOf({ config }, 'categories').map((c) => String(c.name ?? ''));
      rate = config.misc?.rss_rate == null ? null : Number(config.misc.rss_rate);
      adding.name ||= nextName();
      error = '';
      if (feed) fill(feed, $state.snapshot(rows), $state.snapshot(defaults));
    } catch (e) {
      error = messageOf(e);
    }
    sabWeb(instance, 'config/rss').then((html) => (next = nextScanOf(html)), () => (next = ''));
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

  function fill(f: RssFeed, edited: typeof rows = [], typed?: typeof defaults) {
    const next = { cat: f.cat || sabDefault, pp: f.pp, script: f.script || sabDefault, priority: f.priority };
    if (!typed || JSON.stringify(next) !== savedDefaults) defaults = next;
    savedDefaults = JSON.stringify(next);
    rows = [{ ...newFilter(), order: null }, ...f.filters.map((x, i) => ({ ...x, order: i }))].map((row) => {
      const saved = filterKey(row);
      const mine = edited.find((r) => r.saved === saved && (r.order === null) === (row.order === null));
      return { ...(mine ?? row), order: row.order, saved };
    });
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
      message = t('sab.rss.exists', { name });
      return;
    }
    if (await act(() => addFeed(instance, name, adding.uri.trim(), adding.enable), t('sab.rss.added', { name }))) {
      adding = { enable: true, name: nextName(), uri: '' };
      open(name);
    }
  }

  const toggle = (f: RssFeed) => act(() => sabRun(feedCall(instance, f.name, [['enable', f.enable ? '0' : '1']])), t(f.enable ? 'sab.rss.disabled' : 'sab.rss.enabled', { name: f.name }));

  async function saveUri() {
    const f = editing!;
    if (await act(() => sabRun(feedCall(instance, f.name, feedEditFields(editUri, editFetch))), t('sab.rss.saved', { name: f.name }))) editOpen = false;
  }

  async function remove() {
    const name = removing;
    await act(() => deleteFeed(instance, name), t('sab.rss.deleted', { name }));
    if (current === name) current = '';
  }

  async function read(name: string) {
    const ok = await act(() => readFeed(instance, name), t('sab.rss.read', { name }));
    if (ok && current) await loadResults();
    return ok;
  }

  const saveRate = () => act(() => sabRun(setConfigCall(instance, { section: 'misc', key: 'rss_rate', value: String(rate) })), t('arr.saved', { name: t('sab.rss.interval') }));

  const readAll = () => act(() => sabRun(rssNowCall(instance)), t('sab.rss.readingAll'));

  const saveDefaults = () => act(() => sabRun(feedCall(instance, current, feedDefaults(defaults))), t('arr.saved', { name: t('sab.rss.defaults') })).then(loadResults);

  async function saveFilter(i: number) {
    const f = feed!;
    const row = rows[i];
    const index = i === 0 ? f.filters.length : i - 1;
    const move = moveOf(row.order, index);
    await act(async () => {
      await sabRun(filterCall(instance, f, index, row, move));
      await sabRun(feedCall(instance, f.name, feedDefaults(f)));
      rows[i].saved = '';
    }, t(i === 0 ? 'sab.rss.filterAdded' : 'sab.rss.filterSaved'));
    await loadResults();
  }

  async function removeFilter(i: number) {
    await act(() => sabRun(deleteFilterCall(instance, current, i - 1)), t('sab.rss.filterDeleted'));
    await loadResults();
  }

  const pageAction = (work: () => Promise<unknown>, done: string) => act(work, done).then(loadResults);

  const download = (item: RssItem) => pageAction(() => downloadItem(instance, current, item), t('sab.rss.sent', { name: item.title }));
</script>

{#if current && feed}
  <div class="bar">
    <h2><button class="link" onclick={() => ((current = ''), (message = ''))}>{t('section.rss')}</button> › {feed.name}</h2>
  </div>

  {#if message}<Notice>{message}</Notice>{/if}
  {#if results?.error}<Notice>{results.error}</Notice>{/if}

  <h3>{t('sab.rss.defaults')}</h3>
  <div class="row">
    <label class="field"><span>{t('act.col.category')}</span>
      <select class="input" bind:value={defaults.cat}>
        {#if !catChoices.includes(defaults.cat)}<option value={defaults.cat}>{defaults.cat}</option>{/if}
        {#each catChoices as c (c)}<option value={c}>{choiceName(c)}</option>{/each}
      </select>
    </label>
    <label class="field"><span>{t('prov.priority')}</span>
      <select class="input" bind:value={defaults.priority}>{#each nzbPriorities() as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select>
    </label>
    <label class="field"><span>{t('sab.col.pp')}</span>
      <select class="input" bind:value={defaults.pp}>{#each processing() as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select>
    </label>
    <label class="field"><span>{t('sab.col.script')}</span>
      <select class="input" bind:value={defaults.script}>
        {#if !scriptChoices.includes(defaults.script)}<option value={defaults.script}>{defaults.script}</option>{/if}
        {#each scriptChoices as s (s)}<option value={s}>{choiceName(s)}</option>{/each}
      </select>
    </label>
    <button class="btn" disabled={busy} onclick={saveDefaults}>{t('arr.save')}</button>
  </div>

  <h3>{t('sab.rss.filters')}</h3>
  <div class="scrollx">
    <table class="list filters">
      <thead><tr><th>{t('arr.enabled')}</th><th>{t('sab.rss.order')}</th><th>{t('arr.type')}</th><th>{t('sab.rss.filter')}</th><th>{t('act.col.category')}</th><th>{t('prov.priority')}</th><th>{t('sab.col.pp')}</th><th>{t('sab.col.script')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
      <tbody>
        {#each rows as r, i (i)}
          <tr class:new={i === 0}>
            <td data-label={t('arr.enabled')}><input type="checkbox" aria-label={t('arr.enabled')} bind:checked={r.enabled} /></td>
            <td data-label={t('sab.rss.order')}><input class="input order" type="number" min="0" aria-label={t('sab.rss.order')} bind:value={r.order} /></td>
            <td data-label={t('arr.type')}><select class="input" aria-label={t('arr.type')} bind:value={r.type}>{#each filterTypes() as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select></td>
            <td data-label={t('sab.rss.filter')}><input class="input" aria-label={t('sab.rss.filter')} autocomplete="off" spellcheck="false" placeholder={i === 0 ? t('sab.rss.newFilter') : ''} bind:value={r.text} /></td>
            <td data-label={t('act.col.category')}>
              <select class="input" aria-label={t('act.col.category')} bind:value={r.cat}>
                {#if !catChoices.includes(r.cat)}<option value={r.cat}>{r.cat}</option>{/if}
                {#each catChoices as c (c)}<option value={c}>{choiceName(c)}</option>{/each}
              </select>
            </td>
            <td data-label={t('prov.priority')}><select class="input" aria-label={t('prov.priority')} bind:value={r.priority}>{#each nzbPriorities() as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select></td>
            <td data-label={t('sab.col.pp')}><select class="input" aria-label={t('sab.col.pp')} bind:value={r.pp}>{#each processing() as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select></td>
            <td data-label={t('sab.col.script')}>
              <select class="input" aria-label={t('sab.col.script')} bind:value={r.script}>
                {#if !scriptChoices.includes(r.script)}<option value={r.script}>{r.script}</option>{/if}
                {#each scriptChoices as s (s)}<option value={s}>{choiceName(s)}</option>{/each}
              </select>
            </td>
            <td class="end">
              <button class="btn small" disabled={busy || !r.text.trim()} onclick={() => saveFilter(i)}>{t(i === 0 ? 'arr.add' : 'arr.save')}</button>
              {#if i > 0}<button class="btn small danger" disabled={busy} onclick={() => removeFilter(i)}>{t('common.delete')}</button>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <div class="row">
    <button class="btn" disabled={busy} onclick={() => read(feed!.name)}>{t('sab.rss.readFeed')}</button>
    <button class="btn" disabled={busy} onclick={() => (forceOpen = true)}>{t('sab.rss.force')}</button>
    <button class="btn" disabled={busy} onclick={() => (clearOpen = true)}>{t('sab.rss.clear')}</button>
  </div>

  {#if resultsError}
    <Notice kind="info">{t('arr.loadFailed', { name: t('sab.rss.results'), error: resultsError })}</Notice>
  {:else if !results}
    <Skeleton rows={3} label={t('arr.loading', { name: t('sab.rss.results') })} />
  {:else}
    <div class="tabs" role="tablist" aria-label={t('sab.rss.results')}>
      {#each tabs as key (key)}
        <button class="btn ghost" role="tab" aria-selected={tab === key} onclick={() => (tab = key)}>{t(`sab.rss.tab.${key}`)} <span class="badge">{results[key].length}</span></button>
      {/each}
    </div>
    {#if results[tab].length === 0}
      <p class="dim">{t('sab.none')}</p>
    {:else}
      <table class="list">
        <thead><tr><th>{t(tab === 'downloaded' ? 'sab.rss.added.col' : 'sab.pp.0')}</th><th>{t('sab.rss.filter')}</th><th>{t('sab.f.quota_size')}</th><th>{t('sab.key.title')}</th><th>{t('act.col.category')}</th><th>{t('sab.rss.type.age')}</th><th>{t('act.col.source')}</th></tr></thead>
        <tbody>
          {#each results[tab] as item, i (i)}
            <tr>
              <td data-label={t(tab === 'downloaded' ? 'sab.rss.added.col' : 'sab.pp.0')}>
                {#if tab === 'downloaded'}{item.added}{:else}<button class="btn small" disabled={busy} onclick={() => download(item)}>{t('sab.pp.0')}</button>{/if}
              </td>
              <td data-label={t('sab.rss.filter')}>{item.rule}</td>
              <td data-label={t('sab.f.quota_size')}>{item.size}</td>
              <td data-label={t('sab.key.title')} class="title">{item.title}</td>
              <td data-label={t('act.col.category')}>{item.cat}</td>
              <td data-label={t('sab.rss.type.age')}>{item.age}</td>
              <td data-label={t('act.col.source')}>{item.source}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
{:else}
  <div class="bar"><h2>{t('section.rss')}</h2></div>
  <p class="dim">{t('sab.rss.intro')}</p>

  {#if message}<Notice>{message}</Notice>{/if}
  {#if error}
    <Notice>{t('arr.loadFailed', { name: t('section.rss'), error })}</Notice>
  {:else if !feeds}
    <Skeleton rows={3} label={t('arr.loading', { name: t('section.rss') })} />
  {:else}
    <form class="row" onsubmit={(e) => (e.preventDefault(), add())} novalidate>
      <label class="check"><input type="checkbox" bind:checked={adding.enable} /> {t('sab.srv.enable')}</label>
      <label class="field"><span>{t('common.name')}</span><input class="input" autocomplete="off" bind:value={adding.name} /></label>
      <label class="field grow"><span>{t('sab.rss.urls')}</span><input class="input" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder={t('sab.rss.urlsHint')} bind:value={adding.uri} /></label>
      <button class="btn primary" disabled={busy || !adding.name.trim() || !adding.uri.trim()}>{t('arr.add')}</button>
    </form>

    {#if feeds.length === 0}
      <p class="dim">{t('sab.rss.none')}</p>
    {:else}
      <table class="list">
        <thead><tr><th>{t('arr.enabled')}</th><th>{t('sab.rss.feed')}</th><th>URL</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
        <tbody>
          {#each feeds as f (f.name)}
            <tr>
              <td data-label={t('arr.enabled')}><input type="checkbox" aria-label={t('sab.rss.auto', { name: f.name })} checked={f.enable} disabled={busy} onchange={() => toggle(f)} /></td>
              <td data-label={t('sab.rss.feed')}><button class="link" onclick={() => open(f.name)}>{f.name}</button></td>
              <td data-label="URL" class="title">{f.uris.join(', ')}</td>
              <td class="end">
                <button class="btn small" disabled={busy} onclick={async () => (await read(f.name)) && open(f.name)}>{t('sab.rss.readFeed')}</button>
                <button class="btn small" onclick={() => ((editing = f), (editUri = ''), (editFetch = f.fetchDuplicates), (editOpen = true))}>{t('common.edit')}</button>
                <button class="btn small danger" onclick={() => ((removing = f.name), (removeOpen = true))}>{t('common.delete')}</button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
      <div class="row"><button class="btn" disabled={busy} onclick={readAll}>{t('sab.rss.readAll')}</button></div>
    {/if}

    <form class="row" onsubmit={(e) => (e.preventDefault(), saveRate())} novalidate>
      <label class="field"><span>{t('sab.rss.interval')}</span><input class="input" type="number" min="15" max="1440" bind:value={rate} /></label>
      <button class="btn" disabled={busy || rate == null}>{t('arr.save')}</button>
      {#if next}<span class="dim">{t('sab.rss.next', { time: next })}</span>{/if}
    </form>
    <small class="dim">{t('sab.rss.intervalHint')}</small>
  {/if}
{/if}

<Dialog bind:open={editOpen} title={t('arr.editName', { title: editing?.name ?? '' })} {busy}>
  <form onsubmit={(e) => (e.preventDefault(), saveUri())} novalidate>
    <div class="field">
      <label for="rss-uri">{t('sab.rss.urls')}</label>
      <input id="rss-uri" class="input" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder={t('sab.savedReplace')} bind:value={editUri} />
      <small class="dim">{t('sab.rss.savedUrls', { urls: editing?.uris.join(', ') ?? '' })}</small>
    </div>
    <div class="field">
      <label class="check"><input type="checkbox" bind:checked={editFetch} /> {t('sab.rss.fetchDuplicates')}</label>
      <small class="dim">{t('sab.rss.fetchDuplicatesHelp')}</small>
    </div>
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={() => (editOpen = false)}>{t('common.cancel')}</button>
      <button class="btn primary" disabled={busy || (!editUri.trim() && editFetch === editing?.fetchDuplicates)}>{t('arr.save')}</button>
    </div>
  </form>
</Dialog>

<ConfirmDialog bind:open={removeOpen} title={t('arr.deleteTitle', { title: removing })} label={t('common.delete')} danger onconfirm={remove}>
  <p>{t('sab.rss.deleteText')}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={forceOpen} title={t('sab.rss.forceTitle')} label={t('sab.rss.force')} danger onconfirm={() => pageAction(() => forceDownload(instance, current), t('sab.rss.forced'))}>
  <p>{t('sab.rss.forceText', { name: current })}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={clearOpen} title={t('sab.rss.clearTitle')} label={t('sab.rss.clear')} danger onconfirm={() => pageAction(() => clearDownloaded(instance, current), t('sab.rss.cleared'))}>
  <p>{t('sab.rss.clearText', { name: current })}</p>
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
