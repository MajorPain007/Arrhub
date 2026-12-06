<script lang="ts">
  import { untrack } from 'svelte';
  import Backdrop from '../components/Backdrop.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Count from '../components/Count.svelte';
  import Empty from '../components/Empty.svelte';
  import FieldPicker from '../components/FieldPicker.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Progress from '../components/Progress.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import AddNzbDialog from '../components/AddNzbDialog.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import ImportDialog from '../components/ImportDialog.svelte';
  import ActivityHistory from './ActivityHistory.svelte';
  import {
    duration,
    limitText,
    posterUrl,
    priorities,
    shelfPosterUrl,
    rate,
    queueFor,
    removeCalls,
    removeDefaults,
    removeMethods,
    grabCalls,
    isPending,
    visibleItems,
    fieldText,
    queueFields,
    queueFieldsKey,
    queueUnknownKey,
    storedQueueFields,
    storedShowUnknown,
    type BlocklistMode,
    type RemovalMethod,
    arrOwned,
    itemRoute,
    sabControls,
    attentionCount,
    canImport,
    needsImport,
    shownItems,
    errorOutdated,
    errorRowKey,
    moveAll,
    moveProblem,
    sabCategories,
    selectedOf,
    toggleAll,
    sabAll,
    shines,
    sabDelete,
    sabItem,
    sabPriority,
    sabSpeedLimit,
    send,
    size,
    type Call,
    type Downloader,
    type QueueItem,
  } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { coverSet, heroUrl } from '../lib/detail.ts';
  import { fanartUrl } from '../lib/library.ts';
  import { latestHead } from '../lib/library.ts';
  import { latestFor, latestStatus, type Latest, type Overview } from '../lib/overview.ts';
  import { segmentsOf } from '../lib/menu.ts';
  import { read, write } from '../lib/pick.ts';
  import { detailHref, hrefFor, parseHash } from '../lib/router.ts';
  import type { Instance } from '../lib/instances.ts';
  import { live, markRemoved, reloadQueue, watchQueue } from '../lib/queue.svelte.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instances, only, tab, tabHref }: { instances: Instance[] | null; only?: string; tab: 'queue' | 'history'; tabHref: (t: 'queue' | 'history') => string } = $props();
  let segments = $derived.by(() => {
    const app = instances?.find((i) => i.id === only);
    if (app) return segmentsOf(app.type, parseHash(location.hash), app.id);
    return [{ label: 'Queue', href: tabHref('queue'), active: tab === 'queue', queue: '' }, { label: 'History', href: tabHref('history'), active: tab === 'history' }];
  });
  let queue = $derived(live.queue && only ? queueFor(live.queue, only) : live.queue);
  let inSab = $derived(instances?.some((i) => i.id === only && i.type === 'sabnzbd') ?? false);
  let library = $derived(!only || instances?.some((i) => i.id === only && (i.type === 'sonarr' || i.type === 'radarr')));
  let error = $derived(live.error);
  let actionError = $state('');
  let errorKey = '';
  let busy = $state<Record<string, boolean>>({});
  let onlyAttention = $state(false);
  let needs = $derived(queue ? attentionCount(queue.items) : 0);
  let fields = $state(storedQueueFields(read(queueFieldsKey)));
  let showUnknown = $state(storedShowUnknown(read(queueUnknownKey)));
  let optioning = $state(false);
  let shown = $derived(queue ? shownItems(visibleItems(queue.items, showUnknown), onlyAttention && needs > 0) : []);
  let importing = $state<QueueItem | null>(null);
  let importOpen = $state(false);
  let importInstance = $derived(instances?.find((i) => i.id === importing?.instance));
  let names = $derived(new Map(instances?.map((i) => [i.id, i.name])));

  let removing = $state<QueueItem[]>([]);
  let removeOpen = $state(false);
  let method = $state<RemovalMethod>(removeDefaults().method);
  let blocklist = $state<BlocklistMode>(removeDefaults().blocklist);
  let deleteFiles = $state(removeDefaults().deleteFiles);
  let removeArrItems = $derived(arrOwned(removing));
  let removeSabItems = $derived(removing.filter((i) => !i.queueIds?.length && i.sab));
  let chosen = $derived(shown.filter((i) => selected[i.key]));
  let grabbable = $derived(chosen.filter(isPending));
  const methodLabels: Record<RemovalMethod, [string, string]> = {
    removeFromClient: ['Remove from download client', 'The download is removed from the download client.'],
    changeCategory: ['Change category', 'The download stays in the client and gets the post-import category of the app.'],
    ignore: ['Ignore download', 'The entry leaves the queue of the app, the download stays untouched in the client.'],
  };
  const blocklistLabels: [BlocklistMode, string, string][] = [
    ['none', 'Do not blocklist', 'The release can be grabbed again.'],
    ['search', 'Blocklist and search', 'The release is blocklisted and the app searches for another one at once.'],
    ['only', 'Blocklist only', 'The release is blocklisted, no new search starts.'],
  ];
  let adding = $state(false);
  let limiting = $state<Downloader | null>(null);
  let limitOpen = $state(false);
  let limitValue = $state(0);
  let limitUnit = $state<'%' | 'KB/s'>('KB/s');

  let selected = $state<Record<string, boolean>>({});
  let moving = $state<QueueItem[]>([]);
  let warnOpen = $state(false);
  let moveOpen = $state(false);
  let categories = $state<string[]>([]);
  let category = $state('');
  let categoryError = $state('');
  let categoriesLoading = $state(false);

  const slots = [0, 1, 2, 3, 4];
  let overview = $state<Overview | null>(null);
  let added = $derived<Latest[]>(overview ? latestFor(overview, only) : []);
  let overviewFailed = $state(false);
  let head = $derived(latestHead(overviewFailed ? 'unreachable' : latestStatus(overview, only), added[0]?.title));
  const name = (id: string) => names.get(id) ?? id;

  $effect(() => {
    if (tab === 'queue') return watchQueue();
  });

  $effect(() => {
    if (needs === 0) onlyAttention = false;
  });

  $effect(() => {
    if (library && tab === 'history') loadAdded();
  });

  async function loadAdded() {
    try {
      overview = await request<Overview>('GET', '/api/overview');
      overviewFailed = false;
    } catch {
      overviewFailed = true;
    }
  }

  $effect(() => {
    const items = live.queue?.items;
    untrack(() => {
      if (items && actionError && errorOutdated(items, errorKey)) actionError = '';
    });
  });

  async function act(key: string, call: Call, done: string) {
    busy[key] = true;
    try {
      await send(call);
      actionError = '';
      toast(done);
    } catch (e) {
      actionError = messageOf(e);
      errorKey = errorRowKey(queue?.items, key);
    } finally {
      await reloadQueue();
      delete busy[key];
    }
  }

  function paused(item: QueueItem) {
    return item.sab?.status === 'Paused';
  }

  function priorityValue(item: QueueItem) {
    return priorities.find((p) => p.label === item.sab?.priority)?.value ?? 0;
  }

  function askRemove(items: QueueItem[]) {
    removing = items;
    ({ method, blocklist, deleteFiles } = removeDefaults());
    removeOpen = true;
  }

  async function remove() {
    const items = removing;
    actionError = '';
    try {
      for (const call of removeCalls(items, method, blocklist)) await send(call);
      for (const i of removeSabItems) await send(sabDelete(i.sab!.instance, i.sab!.nzoId, deleteFiles));
    } catch (e) {
      await reloadQueue();
      removing = removing.filter((i) => live.queue?.items.some((q) => q.key === i.key));
      throw e;
    }
    await reloadQueue();
    toast(items.length === 1 ? `${items[0].title} removed` : `${items.length} downloads removed`);
    for (const i of items) {
      markRemoved(i.key);
      delete selected[i.key];
    }
  }

  async function grab() {
    actionError = '';
    busy.grab = true;
    try {
      for (const call of grabCalls(grabbable)) await send(call);
      toast(`${grabbable.length} ${grabbable.length === 1 ? 'download' : 'downloads'} grabbed`);
      for (const i of grabbable) delete selected[i.key];
    } catch (e) {
      actionError = messageOf(e);
      errorKey = '';
    } finally {
      await reloadQueue();
      delete busy.grab;
    }
  }

  function toggleShown() {
    const all = shown.length > 0 && chosen.length === shown.length;
    for (const i of shown) if (all) delete selected[i.key];
    else selected[i.key] = true;
  }

  const statusTip = (item: QueueItem, problem: boolean) => [problem ? 'Needs attention' : item.sab?.status ?? item.status, ...item.warnings].join('\n');

  function setFields(next: string[]) {
    fields = storedQueueFields(JSON.stringify(next));
    write(queueFieldsKey, fields);
  }

  function setUnknown(on: boolean) {
    showUnknown = on;
    write(queueUnknownKey, on);
  }

  function askMove(items: QueueItem[]) {
    moving = items;
    if (arrOwned(items).length) warnOpen = true;
    else void openMove();
  }

  let latestCategories = 0;

  async function openMove() {
    const mine = ++latestCategories;
    categories = [];
    category = '';
    categoryError = '';
    categoriesLoading = true;
    moveOpen = true;
    try {
      const answer = await request<{ categories: string[] }>('GET', sabCategories(moving[0].sab!.instance).path);
      if (mine !== latestCategories) return;
      categories = answer.categories;
      category = categories.find((c) => c !== moving[0].sab!.category) ?? categories[0] ?? '';
    } catch (e) {
      if (mine === latestCategories) categoryError = messageOf(e);
    } finally {
      if (mine === latestCategories) categoriesLoading = false;
    }
  }

  async function move() {
    const problem = moveProblem(categoriesLoading, categoryError, category);
    if (problem) throw new Error(problem);
    const items = moving;
    const failed = await moveAll(items, category);
    for (const i of items) if (!failed.some((f) => f.item === i)) delete selected[i.key];
    if (failed.length) {
      actionError = failed.map((f) => `${f.item.title}: ${f.error}`).join(' · ');
      errorKey = '';
    } else {
      actionError = '';
      toast(`${items.length === 1 ? items[0].title : `${items.length} downloads`} moved to ${category}`);
    }
    await reloadQueue();
  }

  function askLimit(d: Downloader) {
    limiting = d;
    limitValue = Math.round(d.speedLimit / 1024);
    limitUnit = 'KB/s';
    limitOpen = true;
  }

  async function setLimit() {
    const d = limiting!;
    actionError = '';
    await send(sabSpeedLimit(d.instance, Math.max(0, Math.round(limitValue || 0)), limitUnit));
    toast(`Speed limit of ${name(d.instance)} set`);
    await reloadQueue();
  }
</script>

<div class="page">
  <Toolbar
    label="Activity"
    phone={!only}
    {segments}
    actions={tab === 'queue'
      ? [
          ...(inSab ? [{ label: 'Add NZB', icon: 'plus' as const, onclick: () => (adding = true) }] : []),
          { label: 'Refresh', icon: 'refresh', onclick: () => void reloadQueue() },
          { label: 'Grab Selected', icon: 'download', disabled: grabbable.length === 0 || busy.grab, onclick: () => void grab() },
          { label: 'Remove Selected', icon: 'trash', danger: true, disabled: chosen.length === 0, onclick: () => askRemove(chosen) },
          { label: 'Options', icon: 'settings', onclick: () => (optioning = true) },
        ]
      : []}
  />

  {#if library && tab === 'history'}
  <Backdrop src={added[0] ? heroUrl(added[0].instance, added[0].id, added[0].fanartVersion) : ''} narrow={added[0] ? fanartUrl(added[0].instance, added[0].id, added[0].fanartVersion) : ''}>
    <p class="eyebrow">{head.eyebrow}</p>
    <h2>{head.title}</h2>
  </Backdrop>

  <section>
    <h2 class="title">New in the library</h2>
    <div class="posters">
      {#each slots as i (i)}
        {@const a = added[i]}
        <div class="rise" style:--i={i}>
          {#if a}
            <a class="cover" href={detailHref(a.instance, a.id)}>
              <Poster lift src={shelfPosterUrl({ instance: a.instance, seriesId: a.id, posterVersion: a.posterVersion })} srcset={coverSet(a.instance, a.id, 'poster', a.posterVersion)} sizes="(max-width: 768px) 30vw, 15vw" title={a.title} />
              <span class="caption">{a.title}</span>
            </a>
          {:else}
            <Poster lift />
          {/if}
        </div>
      {/each}
    </div>
  </section>
  {/if}

  {#if tab === 'history'}
    <ActivityHistory {instances} {only} />
  {:else}
  <section>
    {#if error}
      <Notice>The queue could not be loaded: {error}</Notice>
    {/if}
    {#each queue?.errors ?? [] as e (e.instance)}
      <Notice>{e.error}</Notice>
    {/each}
    {#if actionError}
      <Notice>{actionError}</Notice>
    {/if}

    {#if queue?.downloaders.length}
      <div class="downloaders">
        {#each queue.downloaders as d (d.instance)}
          {@const key = `all/${d.instance}`}
          {@const own = shown.filter((i) => sabControls(i, inSab) && i.sab?.instance === d.instance)}
          {@const picked = selectedOf(own, selected, d.instance)}
          <div class="downloader">
            <span class="badge">{name(d.instance)}</span>
            {#if d.paused}<span class="badge err">Paused</span>{:else}<Count value={d.speed} format={rate} />{/if}
            <span class="dim">Limit: {limitText(d)}</span>
            <span class="buttons">
              {#if own.length}
                <label class="check"><input type="checkbox" aria-label="Select all in {name(d.instance)}" checked={picked.length === own.length} onchange={() => (selected = toggleAll(selected, own, d.instance))} />Select all</label>
                <button class="btn small" disabled={!picked.length} aria-label="Move selected downloads of {name(d.instance)} to category" onclick={() => askMove(picked)}><Icon name="folder" size={16} />Move to category</button>
              {/if}
              <button class="btn small" disabled={busy[key]} onclick={() => act(key, sabAll(d.instance, d.paused ? 'resume' : 'pause'), `${name(d.instance)} ${d.paused ? 'resumed' : 'paused'}`)}>
                <Icon name={d.paused ? 'play' : 'pause'} size={16} />{d.paused ? 'Resume all' : 'Pause all'}
              </button>
              <button class="btn small" onclick={() => askLimit(d)}><Icon name="gauge" size={16} />Speed limit</button>
            </span>
          </div>
        {/each}
      </div>
    {/if}

    {#if needs > 0}
      <div class="filter">
        <button class="btn small" class:active={onlyAttention} aria-pressed={onlyAttention} onclick={() => (onlyAttention = !onlyAttention)}>
          <Icon name="alert" size={16} />Needs attention ({needs})
        </button>
      </div>
    {/if}

    {#if shown.length > 0}
      <div class="selectbar">
        <label class="check"><input type="checkbox" checked={chosen.length === shown.length} onchange={toggleShown} aria-label="Select all shown downloads" />Select all</label>
        {#if chosen.length}<span class="dim">{chosen.length} selected</span>{/if}
      </div>
    {/if}

    {#if queue === null && !error}
      <Skeleton rows={2} label="Loading the queue…" />
    {:else if queue?.items.length === 0}
      <Empty icon="download" text="Nothing in the queue" />
    {/if}
    <div class="queue">
      {#each shown as item, i (item.key)}
        {@const sab = item.sab}
        {@const problem = needsImport(item)}
        {@const route = itemRoute(item)}
        <div class="row scrim rise" class:problem style:--i={i}>
          <label class="pick"><input type="checkbox" bind:checked={selected[item.key]} aria-label="Select {item.title}" /></label>
          {#if route}<a class="thumb" href={hrefFor(route)} tabindex="-1" aria-hidden="true"><Poster src={posterUrl(item)} title={item.title} width="40px" /></a>{:else}<Poster src={posterUrl(item)} title={item.title} width="40px" />{/if}
          <div class="meta">
            <span class="name">
              <span class="alert" class:ok={!problem && !item.warnings.length} role="img" aria-label={statusTip(item, problem)} title={statusTip(item, problem)}><Icon name={problem || item.warnings.length ? 'alert' : paused(item) ? 'pause' : isPending(item) ? 'history' : 'download'} size={16} /></span>
              <span class="badge">{name(item.instance)}</span>
              {#if sab && sab.instance !== item.instance}<span class="badge">{name(sab.instance)}</span>{/if}
              {#if route}<a class="link" href={hrefFor(route)}>{item.title}</a>{:else}{item.title}{/if}
              {#if item.episodes}<span class="dim">{item.episodes.join(', ')}</span>{/if}
            </span>
            <span class="facts dim">
              {#each queueFields.filter((f) => fields.includes(f.key)) as f (f.key)}
                {@const text = fieldText(item, f.key)}
                {#if f.key === 'timeLeft' && item.timeLeft > 0}<span title={f.label}><Count value={item.timeLeft} format={duration} /> left</span>
                {:else if text}<span title={f.label} class:path={f.key === 'outputPath' || f.key === 'release'}>{text}</span>{/if}
              {/each}
            </span>
            <Progress value={item.progress} shine={shines(item)} label="Download progress of {item.title}" />
            {#if problem && item.warnings.length}
              <details class="messages">
                <summary>Import problem ({item.warnings.length} message{item.warnings.length === 1 ? '' : 's'})</summary>
                {#each item.warnings as w, n (n)}<span class="warning">{w}</span>{/each}
              </details>
            {:else}
              {#each item.warnings as w, n (n)}<span class="warning">{w}</span>{/each}
            {/if}
          </div>
          <div class="buttons">
            {#if canImport(item) && !item.downloadId}
              <span class="dim">Import it from the instance under Activity → Manual Import (folder)</span>
            {:else if canImport(item)}
              <button class="btn small primary" aria-label="Import {item.title}" onclick={() => ((importing = item), (importOpen = true))}>
                <Icon name="user" size={16} />Import
              </button>
            {/if}
            {#if sab}
              <button
                class="btn small ghost"
                disabled={busy[item.key]}
                aria-label="{paused(item) ? 'Resume' : 'Pause'} {item.title}"
                title={paused(item) ? 'Resume' : 'Pause'}
                onclick={() => act(item.key, sabItem(sab.instance, sab.nzoId, paused(item) ? 'resume' : 'pause'), `${item.title} ${paused(item) ? 'resumed' : 'paused'}`)}
              >
                <Icon name={paused(item) ? 'play' : 'pause'} size={16} />
              </button>
              {#if sabControls(item, inSab)}
                <select
                  class="input priority"
                  aria-label="Priority of {item.title}"
                  disabled={busy[item.key]}
                  value={priorityValue(item)}
                  onchange={async (e) => {
                    const select = e.currentTarget;
                    await act(item.key, sabPriority(sab.instance, sab.nzoId, Number(select.value)), `Priority of ${item.title} changed`);
                    const fresh = queue?.items.find((i) => i.key === item.key);
                    if (fresh) select.value = String(priorityValue(fresh));
                  }}
                >
                  {#each priorities as p (p.value)}<option value={p.value}>{p.label}</option>{/each}
                </select>
                <button class="btn small ghost" disabled={busy[item.key]} aria-label="Move {item.title} to another category" title="Move to category" onclick={() => askMove([item])}>
                  <Icon name="folder" size={16} />
                </button>
              {/if}
            {/if}
            <button class="btn small ghost" disabled={busy[item.key]} aria-label="Remove {item.title}" title="Remove" onclick={() => askRemove([item])}>
              <Icon name="trash" size={16} />
            </button>
          </div>
        </div>
      {/each}
    </div>
  </section>
  {/if}
</div>

{#if importing && importInstance}
  <ImportDialog bind:open={importOpen} instance={importInstance} downloadId={importing.downloadId!} title={importing.title} ondone={reloadQueue} />
{/if}

<ConfirmDialog bind:open={removeOpen} title={removing.length === 1 ? `Remove ${removing[0].title}?` : `Remove ${removing.length} downloads?`} label="Remove" danger onconfirm={remove}>
  {#if removeArrItems.length}
    <fieldset class="group">
      <legend>Removal method</legend>
      {#each removeMethods(removeArrItems) as m (m)}
        <label class="check"><input type="radio" name="removal-method" value={m} bind:group={method} />{methodLabels[m][0]}</label>
        {#if method === m}<span class="dim">{methodLabels[m][1]}</span>{/if}
      {/each}
    </fieldset>
    <fieldset class="group">
      <legend>Blocklist</legend>
      {#each blocklistLabels as [value, text, hint] (value)}
        <label class="check"><input type="radio" name="blocklist-mode" {value} bind:group={blocklist} />{text}</label>
        {#if blocklist === value}<span class="dim">{hint}</span>{/if}
      {/each}
    </fieldset>
  {/if}
  {#if removeSabItems.length}
    <p>{[...new Set(removeSabItems.map((i) => name(i.sab!.instance)))].join(', ')} deletes {removeSabItems.length === 1 ? 'the download' : `${removeSabItems.length} downloads`} from its queue.</p>
    <label class="check"><input type="checkbox" bind:checked={deleteFiles} />Delete files</label>
  {/if}
</ConfirmDialog>

<FieldPicker bind:open={optioning} title="Queue options" options={queueFields} value={fields} onchange={setFields}>
  <label class="check unknown"><input type="checkbox" checked={showUnknown} onchange={(e) => setUnknown(e.currentTarget.checked)} />Show Unknown Items</label>
</FieldPicker>

<ConfirmDialog
  bind:open={warnOpen}
  title="Downloads of Sonarr or Radarr"
  label="Move"
  danger
  onconfirm={async () => {
    void openMove();
  }}
>
  <p>{arrOwned(moving).length === 1 ? '1 download came' : `${arrOwned(moving).length} downloads came`} from Sonarr or Radarr and may not be imported there after moving.</p>
</ConfirmDialog>

<ConfirmDialog bind:open={moveOpen} title="Move to category" label="Move" onconfirm={move}>
  {#if categoryError}
    <Notice>The categories could not be loaded: {categoryError}</Notice>
  {/if}
  <label class="field">
    <span>{moving.length === 1 ? moving[0].title : `${moving.length} downloads`} in {name(moving[0]?.sab?.instance ?? '')}</span>
    <select class="input" bind:value={category}>
      {#each categories as c (c)}<option value={c}>{c === '*' ? 'Default (*)' : c}</option>{/each}
    </select>
  </label>
</ConfirmDialog>

<ConfirmDialog bind:open={limitOpen} title="Speed limit of {name(limiting?.instance ?? '')}" label="Set limit" onconfirm={setLimit}>
  <div class="limit">
    <label class="field"><span>Limit (0 removes it)</span><input class="input" type="number" min="0" bind:value={limitValue} /></label>
    <label class="field"><span>Unit</span>
      <select class="input" bind:value={limitUnit}>
        <option value="KB/s">KB/s</option>
        <option value="%">%</option>
      </select>
    </label>
  </div>
  <p class="dim">Percent needs a maximum line speed in SABnzbd (Config → General → Downloading).</p>
</ConfirmDialog>

{#if inSab && only}
  <AddNzbDialog bind:open={adding} instance={only} onadded={() => void reloadQueue()} />
{/if}

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s5);
  }

  .eyebrow {
    margin: 0;
    color: var(--acc-hover);
    font-size: var(--fs-s);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .title {
    margin-bottom: var(--s3);
    font-size: var(--fs-l);
  }

  .cover {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    color: var(--txt);
    text-decoration: none;
  }

  .caption {
    overflow: hidden;
    font-size: var(--fs-s);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .posters {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: var(--s3);
  }

  section {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }

  .downloaders,
  .queue {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }

  .downloader,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    box-shadow: var(--lg-edge);
  }

  .row {
    flex-wrap: nowrap;
  }

  .buttons {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    margin-left: auto;
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .link {
    color: inherit;
  }

  .link:hover {
    color: var(--acc-hover);
    text-decoration: underline;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1) var(--s3);
    font-size: var(--fs-s);
  }

  .row.problem {
    border-color: var(--warn);
  }

  .alert {
    display: inline-flex;
    vertical-align: middle;
    color: var(--warn);
  }

  .alert.ok {
    color: var(--dim);
  }

  .path {
    overflow-wrap: anywhere;
  }

  .selectbar {
    display: flex;
    align-items: center;
    gap: var(--s3);
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    margin: 0 0 var(--s3);
    padding: 0;
    border: 0;
  }

  .group legend {
    margin-bottom: var(--s1);
    font-weight: 600;
  }

  .unknown {
    margin-top: var(--s3);
  }

  .filter .active {
    border-color: var(--warn);
    color: var(--warn);
  }

  .messages {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    font-size: var(--fs-s);
  }

  .messages summary {
    color: var(--warn);
    cursor: pointer;
  }

  .warning {
    color: var(--warn);
    font-size: var(--fs-s);
    overflow-wrap: anywhere;
  }

  .meta {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--s1);
    min-width: 0;
  }

  .priority {
    width: auto;
    min-height: var(--tap-small);
    padding: 0 var(--s2);
  }

  .pick {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: var(--tap);
    height: var(--tap);
  }

  .pick input {
    width: 18px;
    height: 18px;
    accent-color: var(--acc);
  }

  .limit {
    display: grid;
    grid-template-columns: 2fr 1fr;
    gap: var(--s3);
  }

  @media (max-width: 768px) {
    .posters {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .posters > :nth-child(n + 4) {
      display: none;
    }

    .row {
      flex-wrap: wrap;
      align-items: flex-start;
    }

    .meta {
      flex-basis: calc(100% - 40px - var(--s3));
    }

    .name {
      white-space: normal;
    }

    .buttons {
      width: 100%;
      justify-content: flex-end;
    }
  }
</style>
