<script module lang="ts">
  import type { History } from '../lib/activity.ts';
  
  const kept = new Map<string, History>();
</script>

<script lang="ts">
  import Pager from '../components/Pager.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Dialog from '../components/Dialog.svelte';
  import FieldPicker from '../components/FieldPicker.svelte';
  import HistoryTable from '../components/HistoryTable.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Menu from '../components/Menu.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { archiveShown, eventLabel, hasDetails, historyDetails, historyEvents, historyFields, historyFieldsKey, historyPages, historyUrl, markFailed, purgeDefaults, sabHistoryDelete, sabMarkCompleted, sabPurge, sabRetry, sabRetryAll, send, storedHistoryFields, type Call, type HistoryItem } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import { untrack } from 'svelte';
  import { whenText } from '../lib/system.ts';
  import { keptThenFresh } from '../lib/kept.ts';
  import { read, write } from '../lib/pick.ts';
  import { tableSort } from '../lib/tablesort.svelte.ts';
  import { safeLink } from '../lib/url.ts';
  import type { Instance } from '../lib/instances.ts';
  import { toast } from '../lib/toast.svelte.ts';
  
  let { instances, only }: { instances: Instance[] | null; only?: string } = $props();
  let history = $state<History | null>(null);
  let error = $state('');
  let actionError = $state('');
  let busy = $state<Record<string, boolean>>({});
  let page = $state(1);
  let picked = $state('');
  let instance = $derived(only ?? picked);
  let event = $state('');
  let failing = $state<HistoryItem | null>(null);
  let failOpen = $state(false);
  let fields = $state(storedHistoryFields(read(historyFieldsKey)));
  let optioning = $state(false);
  let info = $state<HistoryItem | null>(null);
  let infoOpen = $state(false);
  let archivedFor = $state('');
  let selected = $state<Record<string, boolean>>({});
  let deleting = $state<HistoryItem[]>([]);
  let deleteOpen = $state(false);
  let permanent = $state(purgeDefaults().permanent);
  let purgeOpen = $state(false);
  let purgeWhat = $state(purgeDefaults().what);
  let purgeFiles = $state(purgeDefaults().deleteFiles);
  let retryAllOpen = $state(false);

  let inSab = $derived(!!only && instances?.some((i) => i.id === only && i.type === 'sabnzbd'));
  let archive = $derived(inSab && archiveShown(archivedFor, only));
  let chosen = $derived((history?.items ?? []).filter((i) => selected[i.key] && i.nzoId));

  const type = untrack(() => instances?.find((i) => i.id === only)?.type ?? '');
  const sorts = type === 'radarr' ? ['title', 'date', 'languages', 'quality'] : type === 'sonarr' ? ['title', 'date'] : [];
  const order = tableSort(`history.${type}`, { key: 'date', ascending: false }, () => (page = 1));
  let sort = $derived(sorts.length && (order.sort !== 'date' || order.ascending) ? { sort: order.sort, ascending: order.ascending } : undefined);

  let sources = $derived((instances ?? []).filter((i) => ['sonarr', 'radarr', 'sabnzbd'].includes(i.type)));
  let names = $derived(new Map(instances?.map((i) => [i.id, i.name])));
  const name = (id: string) => names.get(id) ?? id;

  let latest = 0;

  async function load(fresh = false) {
    const mine = ++latest;
    const url = historyUrl(page, instance, event, false, archive, sort);
    try {
      await keptThenFresh(kept, url, () => request<History>('GET', historyUrl(page, instance, event, fresh && !archive, archive, sort)), (h) => {
        if (mine !== latest) return;
        history = h;
        page = Math.min(page, historyPages(h));
      });
      if (mine === latest) error = '';
    } catch (e) {
      if (mine === latest) error = messageOf(e);
    }
  }

  $effect(() => {
    void [page, instance, event, archive, sort];
    selected = {};
    void load();
  });

  function filter(set: () => void) {
    set();
    page = 1;
  }

  async function act(item: HistoryItem, call: Call, done: string) {
    busy[item.key] = true;
    try {
      await send(call);
      actionError = '';
      toast(done);
    } catch (e) {
      actionError = messageOf(e);
    } finally {
      await load(true);
      delete busy[item.key];
    }
  }

  function setFields(next: string[]) {
    fields = storedHistoryFields(JSON.stringify(next));
    write(historyFieldsKey, fields);
  }

  async function many(call: Call, done: string) {
    actionError = '';
    try {
      await send(call);
      toast(done);
    } catch (e) {
      actionError = messageOf(e);
    } finally {
      selected = {};
      await load(true);
    }
  }

  function askDelete(items: HistoryItem[]) {
    deleting = items;
    permanent = purgeDefaults().permanent;
    deleteOpen = true;
  }

  function askPurge() {
    ({ what: purgeWhat, deleteFiles: purgeFiles, permanent } = purgeDefaults());
    purgeOpen = true;
  }

  const count = (n: number) => t('hist.jobs', { count: n });

  async function markAsFailed() {
    const item = failing!;
    actionError = '';
    await send(markFailed(item.instance, item.historyId!));
    toast(t('hist.markedFailed', { name: item.title }));
    await load(true);
  }
</script>

<Toolbar
  label={t('menu.history')}
  phone
  actions={[
    { label: t('act.refresh'), icon: 'refresh', onclick: () => void load(true) },
    ...(inSab && !archive
      ? [
          { label: t('hist.retryAllFailed'), icon: 'refresh' as const, part: 1, onclick: () => (retryAllOpen = true) },
          { label: t('hist.purgeMenu'), icon: 'trash' as const, part: 1, onclick: askPurge },
        ]
      : []),
    { label: t('calendar.options'), icon: 'options', end: true, onclick: () => (optioning = true) },
  ]}
>
  <Menu label={t('wanted.filter')} icon="filter" iconly>{@render choices()}</Menu>
</Toolbar>

<section>

  {#if inSab && only && chosen.length}
    <div class="selection">
      <span>{t('act.selected', { count: chosen.length })}</span>
      <button class="btn small" onclick={() => many(sabMarkCompleted(only, chosen.map((i) => i.nzoId!)), t('hist.markedCompleted', { name: count(chosen.length) }))}>{t('hist.markCompleted')}</button>
      <button class="btn small danger" onclick={() => askDelete(chosen)}><Icon name="trash" size={16} />{t('hist.deleteMenu')}</button>
      <button class="btn small ghost" onclick={() => (selected = {})}>{t('hist.clearSelection')}</button>
    </div>
  {/if}

  {#if error}
    <Notice>{t('hist.failed', { error })}</Notice>
  {/if}
  {#each history?.errors ?? [] as e (e.instance)}
    <Notice>{e.error}</Notice>
  {/each}
  {#if actionError}
    <Notice>{actionError}</Notice>
  {/if}
  {#if history?.truncated}
    <p class="dim">{t('hist.truncated')}</p>
  {/if}

  {#if history === null && !error}
    <Skeleton rows={3} label={t('hist.loading')} />
  {:else if history?.items.length === 0}
    <Notice kind="info">{t('hist.empty')}</Notice>
  {/if}

  {#if history?.items.length}<HistoryTable items={history.items} {instances} {only} {fields} pick={!!inSab} sort={order} {sorts} bind:selected onoptions={() => (optioning = true)} {controls} />{/if}

  {#if history?.items.length}<Pager page={history.page} pages={historyPages(history)} total={history.total} onpage={(to) => (page = to)} />{/if}
</section>

{#snippet choices()}
    {#if !only}
      <label class="field"><span>{t('logs.instance')}</span>
        <select class="input" value={instance} onchange={(e) => filter(() => (picked = e.currentTarget.value))}>
          <option value="">{t('hist.allInstances')}</option>
          {#each sources as i (i.id)}<option value={i.id}>{i.name || i.id}</option>{/each}
        </select>
      </label>
    {/if}
    <label class="field"><span>{t('hist.event')}</span>
      <select class="input" value={event} onchange={(e) => filter(() => (event = e.currentTarget.value))}>
        <option value="">{t('hist.allEvents')}</option>
        {#each historyEvents as ev (ev)}<option value={ev}>{eventLabel(ev)}</option>{/each}
      </select>
    </label>
    {#if inSab}
      <label class="field"><span>{t('common.show')}</span>
        <select class="input" value={archive ? 'archive' : 'history'} onchange={(e) => filter(() => (archivedFor = e.currentTarget.value === 'archive' ? only! : ''))}>
          <option value="history">{t('menu.history')}</option>
          <option value="archive">{t('hist.archive')}</option>
        </select>
      </label>
    {/if}
{/snippet}

{#snippet controls(item: HistoryItem)}
          {#if hasDetails(item)}
            <button class="btn small ghost" aria-label={t('act.detailsOf', { name: item.title })} title={t('diag.details')} onclick={() => { info = item; infoOpen = true; }}>
              <Icon name="info" size={12} />
            </button>
          {/if}
          {#if item.event === 'failed' && item.nzoId}
            <button class="btn small" disabled={busy[item.key]} onclick={() => act(item, sabRetry(item.instance, item.nzoId!), t('hist.retried', { name: item.title }))}>
              <Icon name="refresh" size={16} />{t('hist.retry')}
            </button>
            {#if inSab}
              <button class="btn small" disabled={busy[item.key]} onclick={() => act(item, sabMarkCompleted(item.instance, [item.nzoId!]), t('hist.markedCompleted', { name: item.title }))}>{t('hist.markCompleted')}</button>
            {/if}
          {/if}
          {#if inSab && item.nzoId}
            <button class="btn small ghost" disabled={busy[item.key]} aria-label={t('hist.deleteItem', { name: item.title })} title={t('common.delete')} onclick={() => askDelete([item])}><Icon name="trash" size={16} /></button>
          {/if}
{/snippet}

<FieldPicker bind:open={optioning} title={t('library.tableOptions')} options={historyFields} value={fields} onchange={setFields} />

<Dialog bind:open={infoOpen} title={info ? eventLabel(info.event) : ''}>
  <dl class="details">
    {#each info ? historyDetails(info) : [] as d}
      <dt>{d.label}</dt>
      <dd>{#if d.label === t('act.col.infoUrl') && safeLink(d.value)}<a href={safeLink(d.value)} target="_blank" rel="noreferrer noopener">{d.value}</a>{:else if d.label === t('act.col.published')}{whenText(d.value)}{:else}{d.value}{/if}</dd>
    {/each}
  </dl>
  <div class="actions">
    {#if info?.event === 'grabbed' && info.historyId}<button class="btn danger left" disabled={busy[info.key]} onclick={() => { failing = info; infoOpen = false; failOpen = true; }}>{t('hist.markFailed')}</button>{/if}
    <button class="btn" onclick={() => (infoOpen = false)}>{t('common.close')}</button>
  </div>
</Dialog>

<ConfirmDialog bind:open={failOpen} title={t('hist.markFailedTitle', { name: failing?.title ?? '' })} label={t('hist.markFailed')} danger onconfirm={markAsFailed}>
  <p>{t('hist.markFailedText', { name: name(failing?.instance ?? '') })}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={deleteOpen} title={t('hist.deleteTitle', { name: deleting.length === 1 ? deleting[0].title : count(deleting.length) })} label={t('common.delete')} danger onconfirm={() => many(sabHistoryDelete(only!, deleting.map((i) => i.nzoId!), archive || permanent), t('hist.deleted', { name: count(deleting.length) }))}>
  {#if archive}
    <p>{t('hist.deleteForGood', { name: name(only ?? ''), count: deleting.length })}</p>
  {:else}
    <p>{t('hist.moveToArchive', { name: name(only ?? ''), count: deleting.length })}</p>
    <label class="check"><input type="checkbox" bind:checked={permanent} />{t('hist.permanent')}</label>
  {/if}
</ConfirmDialog>

<ConfirmDialog bind:open={purgeOpen} title={t('hist.purgeTitle')} label={t('hist.purge')} danger onconfirm={() => many(sabPurge(only!, purgeWhat, purgeFiles, permanent), t('hist.purged'))}>
  <fieldset class="choices">
    <legend>{t('act.remove')}</legend>
    <label class="check"><input type="radio" bind:group={purgeWhat} value="failed" />{t('hist.failedJobs')}</label>
    <label class="check"><input type="radio" bind:group={purgeWhat} value="completed" />{t('hist.completedJobs')}</label>
  </fieldset>
  {#if purgeWhat === 'failed'}<label class="check"><input type="checkbox" bind:checked={purgeFiles} />{t('hist.purgeFiles')}</label>{/if}
  <label class="check"><input type="checkbox" bind:checked={permanent} />{t('hist.permanentPurge')}</label>
</ConfirmDialog>

<ConfirmDialog bind:open={retryAllOpen} title={t('hist.retryAllTitle')} label={t('hist.retryAll')} onconfirm={() => many(sabRetryAll(only!), t('hist.retriedAll'))}>
  <p>{t('hist.retryAllText', { name: name(only ?? '') })}</p>
</ConfirmDialog>

<style>
  .selection {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
  }

  .choices {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    margin: 0 0 var(--s2);
    padding: 0;
    border: 0;
  }

  section {
    display: flex;
    flex-direction: column;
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
</style>
