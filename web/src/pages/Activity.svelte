<script lang="ts">
  import { untrack } from 'svelte';
  import Backdrop from '../components/Backdrop.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Count from '../components/Count.svelte';
  import Empty from '../components/Empty.svelte';
  import FieldPicker from '../components/FieldPicker.svelte';
  import Guard from '../components/Guard.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Progress from '../components/Progress.svelte';
  import QueueTable from '../components/QueueTable.svelte';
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
    arrQueueFields,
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
    sabAll,
    shines,
    sabDelete,
    sabItem,
    sabPriority,
    sabSpeedLimit,
    send,
    type Call,
    type Downloader,
    type QueueItem,
  } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import { look } from '../lib/look.svelte.ts';
  import { coverSet, heroUrl } from '../lib/detail.ts';
  import { fanartUrl } from '../lib/library.ts';
  import { latestHead } from '../lib/library.ts';
  import { latestFor, latestStatus, type Latest, type Overview } from '../lib/overview.ts';
  import { segmentsOf } from '../lib/menu.ts';
  import { read, write } from '../lib/pick.ts';
  import { detailHref, hrefFor, parseHash } from '../lib/router.ts';
  import type { Instance } from '../lib/instances.ts';
  import { statusText } from '../lib/facts.ts';
  import { live, markRemoved, reloadQueue, watchQueue } from '../lib/queue.svelte.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instances, only, tab, tabHref }: { instances: Instance[] | null; only?: string; tab: 'queue' | 'history'; tabHref: (t: 'queue' | 'history') => string } = $props();
  let segments = $derived.by(() => {
    const app = instances?.find((i) => i.id === only);
    if (app) return segmentsOf(app.type, parseHash(location.hash), app.id);
    return [{ label: t('menu.queue'), href: tabHref('queue'), active: tab === 'queue', queue: '' }, { label: t('menu.history'), href: tabHref('history'), active: tab === 'history' }];
  });
  let queue = $derived(live.queue && only ? queueFor(live.queue, only) : live.queue);
  let inSab = $derived(instances?.some((i) => i.id === only && i.type === 'sabnzbd') ?? false);
  let library = $derived(!look.arr && (!only || instances?.some((i) => i.id === only && (i.type === 'sonarr' || i.type === 'radarr'))));
  let error = $derived(live.error);
  let actionError = $state('');
  let errorKey = '';
  let busy = $state<Record<string, boolean>>({});
  let onlyAttention = $state(false);
  const fieldsKey = look.arr ? `${queueFieldsKey}.arr` : queueFieldsKey;
  const startFields = look.arr ? arrQueueFields() : undefined;
  let fields = $state(storedQueueFields(read(fieldsKey), startFields));
  let showUnknown = $state(storedShowUnknown(read(queueUnknownKey)));
  let optioning = $state(false);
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
  let chosen = $derived(queue?.items.filter((i) => selected[i.key]) ?? []);
  let grabbable = $derived(chosen.filter(isPending));
  const blocklistModes: BlocklistMode[] = ['none', 'search', 'only'];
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
    return item.sab?.status.toLowerCase() === 'paused';
  }

  function priorityValue(item: QueueItem) {
    return priorities.find((p) => p.key === item.sab?.priority.toLowerCase())?.value ?? 0;
  }

  function askRemove(items: QueueItem[]) {
    removing = items;
    ({ method, blocklist, deleteFiles } = removeDefaults());
    removeOpen = true;
  }

  async function remove() {
    const items = removing;
    actionError = '';
    markRemoved(items.map((i) => i.key));
    try {
      for (const call of removeCalls(items, method, blocklist)) await send(call);
      for (const i of removeSabItems) await send(sabDelete(i.sab!.instance, i.sab!.nzoId, deleteFiles));
    } catch (e) {
      await reloadQueue();
      removing = removing.filter((i) => live.queue?.items.some((q) => q.key === i.key));
      throw e;
    }
    await reloadQueue();
    toast(items.length === 1 ? t('act.removedOne', { title: items[0].title }) : t('act.removed', { count: items.length }));
    for (const i of items) {
      delete selected[i.key];
    }
  }

  async function grab() {
    actionError = '';
    busy.grab = true;
    try {
      for (const call of grabCalls(grabbable)) await send(call);
      toast(t('act.grabbed', { count: grabbable.length }));
      for (const i of grabbable) delete selected[i.key];
    } catch (e) {
      actionError = messageOf(e);
      errorKey = '';
    } finally {
      await reloadQueue();
      delete busy.grab;
    }
  }

  function toggleShown(shown: QueueItem[]) {
    const all = shown.length > 0 && shown.every((i) => selected[i.key]);
    for (const i of shown) if (all) delete selected[i.key];
    else selected[i.key] = true;
  }

  const statusTip = (item: QueueItem, problem: boolean) => [problem ? t('overview.section.needs') : statusText(item.sab?.status ?? item.status), ...item.warnings].join('\n');

  function setFields(next: string[]) {
    fields = storedQueueFields(JSON.stringify(next));
    write(fieldsKey, fields);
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
      toast(items.length === 1 ? t('act.movedOne', { title: items[0].title, category }) : t('act.moved', { count: items.length, category }));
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
    toast(t('act.limitSet', { name: name(d.instance) }));
    await reloadQueue();
  }
</script>

<div class="page">
  <Toolbar
    label={t('menu.activity')}
    phone={!only}
    {segments}
    actions={tab === 'queue'
      ? [
          ...(inSab ? [{ label: t('act.addNzb'), icon: 'plus' as const, onclick: () => (adding = true) }] : []),
          { label: t('act.refresh'), icon: 'refresh', onclick: () => void reloadQueue() },
          { label: t('act.grabSelected'), icon: 'download', group: 1, disabled: grabbable.length === 0 || busy.grab, onclick: () => void grab() },
          { label: t('act.removeSelected'), icon: 'trash', group: 1, danger: true, disabled: chosen.length === 0, onclick: () => askRemove(chosen) },
          { label: t('calendar.options'), icon: 'settings', end: true, onclick: () => (optioning = true) },
        ]
      : []}
  />

  {#if library && tab === 'history'}
  <Backdrop src={added[0] ? heroUrl(added[0].instance, added[0].id, added[0].fanartVersion) : ''} narrow={added[0] ? fanartUrl(added[0].instance, added[0].id, added[0].fanartVersion) : ''}>
    <p class="eyebrow">{head.eyebrow}</p>
    <h2>{head.title}</h2>
  </Backdrop>

  <Guard>
  <section>
    <h2 class="title">{t('act.newInLibrary')}</h2>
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
  </Guard>
  {/if}

  {#if tab === 'history'}
    <Guard>
    <ActivityHistory {instances} {only} />
    </Guard>
  {:else}
  <section>
    {#if error}
      <Notice>{t('act.queueFailed', { error })}</Notice>
    {/if}
    {#each queue?.errors ?? [] as e (e.instance)}
      <Notice>{e.error}</Notice>
    {/each}
    {#if actionError}
      <Notice>{actionError}</Notice>
    {/if}

    <Guard>
    {@const needs = queue ? attentionCount(queue.items) : 0}
    {@const shown = queue ? shownItems(visibleItems(queue.items, showUnknown), onlyAttention && needs > 0) : []}
    {#if queue?.downloaders.length}
      <Guard>
      <div class="downloaders">
        {#each queue.downloaders as d (d.instance)}
          {@const key = `all/${d.instance}`}
          {@const own = shown.filter((i) => sabControls(i, inSab) && i.sab?.instance === d.instance)}
          {@const picked = selectedOf(own, selected, d.instance)}
          <div class="downloader">
            <button class="btn small lead" class:primary={d.paused} disabled={busy[key]} aria-label={d.paused ? t('act.resumeAll') : t('act.pauseAll')} title={d.paused ? t('act.resumeAll') : t('act.pauseAll')} onclick={() => act(key, sabAll(d.instance, d.paused ? 'resume' : 'pause'), d.paused ? t('act.resumed', { name: name(d.instance) }) : t('act.pausedOne', { name: name(d.instance) }))}>
              <Icon name={d.paused ? 'play' : 'pause'} size={16} />
            </button>
            {#if d.instance !== only}<span class="badge">{name(d.instance)}</span>{/if}
            {#if d.paused}<span class="badge err">{t('overview.paused')}</span>{:else}<Count value={d.speed} format={rate} />{/if}
            <span class="dim limit-text">{t('act.limit', { limit: limitText(d) })}</span>
            <span class="buttons">
              {#if own.length}
                <button class="btn small ghost" disabled={!picked.length} aria-label={t('act.moveSelectedOf', { name: name(d.instance) })} title={t('act.moveTo')} onclick={() => askMove(picked)}><Icon name="folder" size={16} /></button>
              {/if}
              <button class="btn small ghost" aria-label={t('act.speedLimit')} title={t('act.limit', { limit: limitText(d) })} onclick={() => askLimit(d)}><Icon name="gauge" size={16} /></button>
            </span>
          </div>
        {/each}
      </div>
      </Guard>
    {/if}

    {#if needs > 0}
      <div class="filter" {@attach () => () => (onlyAttention = false)}>
        <button class="btn small" class:active={onlyAttention} aria-pressed={onlyAttention} onclick={() => (onlyAttention = !onlyAttention)}>
          <Icon name="alert" size={16} />{t('act.needsCount', { count: needs })}
        </button>
      </div>
    {/if}

    {#if shown.length > 0 && !look.arr}
      <div class="selectbar">
        <label class="check"><input type="checkbox" checked={shown.every((i) => selected[i.key])} onchange={() => toggleShown(shown)} aria-label={t('act.selectAllShown')} />{t('act.selectAll')}</label>
        {#if chosen.length}<span class="dim">{t('act.selected', { count: chosen.length })}</span>{/if}
      </div>
    {/if}

    {#if queue === null && !error}
      <Skeleton rows={2} label={t('act.queueLoading')} />
    {:else if queue?.items.length === 0}
      <Empty icon="download" text={t('act.queueEmpty')} />
    {/if}
    {#if look.arr}
      {#if shown.length}<QueueTable items={shown} {instances} {only} {fields} bind:selected {hold} {controls} />{/if}
    {:else}
    <Guard>
    <div class="queue">
      {#each shown as item, i (item.key)}
        {@const sab = item.sab}
        {@const problem = needsImport(item)}
        {@const tip = statusTip(item, problem)}
        {@const route = itemRoute(item)}
        <div class="row scrim rise" class:problem style:--i={i}>
          {#if sab}
            {@render hold(item, sab)}
          {:else}
            <span class="lead" aria-hidden="true"></span>
          {/if}
          <label class="pick"><input type="checkbox" bind:checked={selected[item.key]} {@attach () => () => delete selected[item.key]} aria-label={t('act.selectItem', { name: item.title })} /></label>
          {#if route}<a class="thumb" href={hrefFor(route)} tabindex="-1" aria-hidden="true"><Poster src={posterUrl(item)} title={item.title} width="40px" /></a>{:else}<Poster src={posterUrl(item)} title={item.title} width="40px" />{/if}
          <div class="meta">
            <span class="name">
              <span class="alert" class:ok={!problem && !item.warnings.length} role="img" aria-label={tip} title={tip}><Icon name={problem || item.warnings.length ? 'alert' : paused(item) ? 'pause' : isPending(item) ? 'history' : 'download'} size={16} /></span>
              {#if item.instance !== only}<span class="badge">{name(item.instance)}</span>{/if}
              {#if sab && sab.instance !== item.instance && sab.instance !== only}<span class="badge">{name(sab.instance)}</span>{/if}
              {#if route}<a class="link" href={hrefFor(route)}>{item.title}</a>{:else}{item.title}{/if}
              {#if item.episodes}<span class="dim">{item.episodes.join(', ')}</span>{/if}
            </span>
            <span class="facts dim">
              {#each queueFields.filter((f) => fields.includes(f.key)) as f (f.key)}
                {@const text = fieldText(item, f.key)}
                {#if f.key === 'timeLeft' && item.timeLeft > 0}<span title={f.label}><Count value={item.timeLeft} format={duration} /> {t('act.left')}</span>
                {:else if text}<span title={f.label} class:path={f.key === 'outputPath' || f.key === 'release'}>{text}</span>{/if}
              {/each}
            </span>
            <Progress value={item.progress} shine={shines(item)} label={t('act.progressOf', { name: item.title })} />
            {#if problem && item.warnings.length}
              <details class="messages">
                <summary>{t('act.importProblem', { count: item.warnings.length })}</summary>
                {#each item.warnings as w, n (n)}<span class="warning">{w}</span>{/each}
              </details>
            {:else}
              {#each item.warnings as w, n (n)}<span class="warning">{w}</span>{/each}
            {/if}
          </div>
          <div class="buttons">
            {@render controls(item)}
          </div>
        </div>
      {/each}
    </div>
    </Guard>
    {/if}
    </Guard>
  </section>
  {/if}
</div>

{#snippet hold(item: QueueItem, sab: NonNullable<QueueItem['sab']>)}
            <button
              class="btn small lead"
              class:primary={paused(item)}
              disabled={busy[item.key]}
              aria-label={paused(item) ? t('act.resumeItem', { name: item.title }) : t('act.pauseItem', { name: item.title })}
              title={paused(item) ? t('act.resume') : t('act.pause')}
              onclick={() => act(item.key, sabItem(sab.instance, sab.nzoId, paused(item) ? 'resume' : 'pause'), paused(item) ? t('act.resumed', { name: item.title }) : t('act.pausedOne', { name: item.title }))}
            >
              <Icon name={paused(item) ? 'play' : 'pause'} size={16} />
            </button>
{/snippet}

{#snippet controls(item: QueueItem)}
  {@const sab = item.sab}
            {#if canImport(item) && !item.downloadId}
              <span class="dim">{t('act.importHint')}</span>
            {:else if canImport(item)}
              <button class="btn small primary" aria-label={t('act.importItem', { name: item.title })} onclick={() => ((importing = item), (importOpen = true))}>
                <Icon name="user" size={16} />{t('act.import')}
              </button>
            {/if}
            {#if sab}
              {#if sabControls(item, inSab)}
                <select
                  class="input priority"
                  aria-label={t('act.priorityOf', { name: item.title })}
                  disabled={busy[item.key]}
                  value={priorityValue(item)}
                  onchange={async (e) => {
                    const select = e.currentTarget;
                    await act(item.key, sabPriority(sab.instance, sab.nzoId, Number(select.value)), t('act.priorityChanged', { name: item.title }));
                    const fresh = queue?.items.find((i) => i.key === item.key);
                    if (fresh) select.value = String(priorityValue(fresh));
                  }}
                >
                  {#each priorities as p (p.value)}<option value={p.value}>{p.label}</option>{/each}
                </select>
                <button class="btn small ghost" disabled={busy[item.key]} aria-label={t('act.moveItem', { name: item.title })} title={t('act.moveTo')} onclick={() => askMove([item])}>
                  <Icon name="folder" size={16} />
                </button>
              {/if}
            {/if}
            <button class="btn small ghost" disabled={busy[item.key]} aria-label={t('act.removeItem', { name: item.title })} title={t('act.remove')} onclick={() => askRemove([item])}>
              <Icon name="trash" size={16} />
            </button>
{/snippet}

{#if importing && importInstance}
  <ImportDialog bind:open={importOpen} instance={importInstance} downloadId={importing.downloadId!} title={importing.title} ondone={reloadQueue} />
{/if}

<ConfirmDialog bind:open={removeOpen} title={removing.length === 1 ? t('act.removeOneTitle', { name: removing[0].title }) : t('act.removeTitle', { count: removing.length })} label={t('act.remove')} danger onconfirm={remove}>
  {#if removeArrItems.length}
    <fieldset class="group">
      <legend>{t('act.method')}</legend>
      {#each removeMethods(removeArrItems) as m (m)}
        <label class="check"><input type="radio" name="removal-method" value={m} bind:group={method} />{t(`act.method.${m}`)}</label>
        {#if method === m}<span class="dim">{t(`act.method.${m}.hint`)}</span>{/if}
      {/each}
    </fieldset>
    <fieldset class="group">
      <legend>{t('menu.blocklist')}</legend>
      {#each blocklistModes as value (value)}
        <label class="check"><input type="radio" name="blocklist-mode" {value} bind:group={blocklist} />{t(`act.blocklist.${value}`)}</label>
        {#if blocklist === value}<span class="dim">{t(`act.blocklist.${value}.hint`)}</span>{/if}
      {/each}
    </fieldset>
  {/if}
  {#if removeSabItems.length}
    <p>{t('act.sabDeletes', { name: [...new Set(removeSabItems.map((i) => name(i.sab!.instance)))].join(', '), count: removeSabItems.length })}</p>
    <label class="check"><input type="checkbox" bind:checked={deleteFiles} />{t('act.deleteFiles')}</label>
  {/if}
</ConfirmDialog>

<FieldPicker bind:open={optioning} title={t('act.queueOptions')} options={queueFields} value={fields} onchange={setFields}>
  <label class="check unknown"><input type="checkbox" checked={showUnknown} onchange={(e) => setUnknown(e.currentTarget.checked)} />{t('act.showUnknown')}</label>
</FieldPicker>

<ConfirmDialog
  bind:open={warnOpen}
  title={t('act.arrDownloads')}
  label={t('act.move')}
  danger
  onconfirm={async () => {
    void openMove();
  }}
>
  <p>{t('act.arrWarn', { count: arrOwned(moving).length })}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={moveOpen} title={t('act.moveTo')} label={t('act.move')} onconfirm={move}>
  {#if categoryError}
    <Notice>{t('act.categoriesFailed', { error: categoryError })}</Notice>
  {/if}
  <label class="field">
    <span>{t('act.movingIn', { what: moving.length === 1 ? moving[0].title : t('act.downloads', { count: moving.length }), name: name(moving[0]?.sab?.instance ?? '') })}</span>
    <select class="input" bind:value={category}>
      {#each categories as c (c)}<option value={c}>{c === '*' ? t('act.defaultCategory') : c}</option>{/each}
    </select>
  </label>
</ConfirmDialog>

<ConfirmDialog bind:open={limitOpen} title={t('act.limitOf', { name: name(limiting?.instance ?? '') })} label={t('act.setLimit')} onconfirm={setLimit}>
  <div class="limit">
    <label class="field"><span>{t('act.limitValue')}</span><input class="input" type="number" min="0" bind:value={limitValue} /></label>
    <label class="field"><span>{t('act.unit')}</span>
      <select class="input" bind:value={limitUnit}>
        <option value="KB/s">KB/s</option>
        <option value="%">%</option>
      </select>
    </label>
  </div>
  <p class="dim">{t('act.percentHint')}</p>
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

  .lead {
    flex: none;
    width: var(--tap);
    min-height: var(--tap);
    padding: 0;
    justify-content: center;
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

    .row .buttons {
      width: 100%;
      justify-content: flex-end;
    }

    .downloader {
      flex-wrap: nowrap;
    }

    .limit-text {
      display: none;
    }
  }
</style>
