<script module lang="ts">
  import type { History } from '../lib/activity.ts';
  import { hrefFor } from '../lib/router.ts';

  const kept = new Map<string, History>();
</script>

<script lang="ts">
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Dialog from '../components/Dialog.svelte';
  import FieldPicker from '../components/FieldPicker.svelte';
  import Empty from '../components/Empty.svelte';
  import HistoryTable from '../components/HistoryTable.svelte';
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Menu from '../components/Menu.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { archiveShown, arrHistoryFields, eventLabel, hasDetails, historyDetails, historyEvents, historyFieldText, historyFields, historyFieldsKey, historyPages, historyRoute, historyUrl, markFailed, posterUrl, purgeDefaults, sabHistoryDelete, sabMarkCompleted, sabPurge, sabRetry, sabRetryAll, send, storedHistoryFields, type Call, type HistoryItem } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { t } from '../lib/i18n.ts';
  import { look } from '../lib/look.svelte.ts';
  import { whenText } from '../lib/system.ts';
  import { keptThenFresh } from '../lib/kept.ts';
  import { read, write } from '../lib/pick.ts';
  import { safeLink } from '../lib/url.ts';
  import type { Instance } from '../lib/instances.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { when } from '../lib/tokens.ts';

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
  const fieldsKey = look.arr ? `${historyFieldsKey}.arr` : historyFieldsKey;
  const startFields = look.arr ? arrHistoryFields() : undefined;
  let fields = $state(storedHistoryFields(read(fieldsKey), startFields));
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

  let sources = $derived((instances ?? []).filter((i) => ['sonarr', 'radarr', 'sabnzbd'].includes(i.type)));
  let names = $derived(new Map(instances?.map((i) => [i.id, i.name])));
  const name = (id: string) => names.get(id) ?? id;

  let latest = 0;

  async function load(fresh = false) {
    const mine = ++latest;
    const url = historyUrl(page, instance, event, false, archive);
    try {
      await keptThenFresh(kept, url, () => request<History>('GET', historyUrl(page, instance, event, fresh && !archive, archive)), (h) => {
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
    void [page, instance, event, archive];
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
    write(fieldsKey, fields);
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

{#if look.arr}
  <Toolbar
    label={t('menu.history')}
    phone
    actions={[
      { label: t('act.refresh'), icon: 'refresh', onclick: () => void load(true) },
      ...(inSab && !archive
        ? [
            { label: t('hist.retryAllFailed'), icon: 'refresh' as const, group: 1, onclick: () => (retryAllOpen = true) },
            { label: t('hist.purgeMenu'), icon: 'trash' as const, group: 1, onclick: askPurge },
          ]
        : []),
      { label: t('calendar.options'), icon: 'settings', end: true, onclick: () => (optioning = true) },
    ]}
  >
    <Menu label={t('wanted.filter')} icon="filter" iconly>{@render choices()}</Menu>
  </Toolbar>
{/if}

<section>
  {#if !look.arr}<div class="filters">
    {@render choices()}
    <button class="btn small" onclick={() => load(true)}><Icon name="refresh" size={16} />{t('act.refresh')}</button>
    <button class="btn small" onclick={() => (optioning = true)}><Icon name="settings" size={16} />{t('calendar.options')}</button>
    {#if inSab && only}
      {#if !archive}
        <button class="btn small" onclick={() => (retryAllOpen = true)}><Icon name="refresh" size={16} />{t('hist.retryAllFailed')}</button>
        <button class="btn small danger" onclick={askPurge}><Icon name="trash" size={16} />{t('hist.purgeMenu')}</button>
      {/if}
    {/if}
  </div>{/if}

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
    <Empty icon="inbox" text={t('hist.empty')} />
  {/if}

  {#if look.arr}
    {#if history?.items.length}<HistoryTable items={history.items} {instances} {only} {fields} pick={!!inSab} bind:selected {controls} />{/if}
  {:else}
  <div class="list">
    {#each history?.items ?? [] as item, i (item.key)}
      {@const route = historyRoute(item)}
      <div class="row scrim rise" style:--i={i}>
        {#if inSab && item.nzoId}<input type="checkbox" aria-label={t('act.selectItem', { name: item.title })} bind:checked={selected[item.key]} />{/if}
        {#if route}<a class="thumb" href={hrefFor(route)} tabindex="-1" aria-hidden="true"><Poster src={posterUrl(item)} title={item.title} width="40px" /></a>{:else}<Poster src={posterUrl(item)} title={item.title} width="40px" />{/if}
        <div class="meta">
          <span class="name">
            <span class="badge">{name(item.instance)}</span>
            <span class="badge" class:err={item.event === 'failed'} class:ok={item.event === 'imported' || item.event === 'completed'}>{eventLabel(item.event)}</span>
            {#if route}<a class="link" href={hrefFor(route)}>{item.title}</a>{:else}{item.title}{/if}
            {#if item.episode}<span class="dim">{item.episode}</span>{/if}
          </span>
          <span class="facts dim">
            <span>{when(item.time)}</span>
            {#each historyFields.filter((f) => fields.includes(f.key)) as f (f.key)}
              {@const text = historyFieldText(item, f.key)}
              {#if text}<span title={f.label} class:release={f.key === 'release'}>{text}</span>{/if}
            {/each}
          </span>
          {#if item.message}<span class="warning">{item.message}</span>{/if}
        </div>
        <div class="buttons">
          {@render controls(item)}
        </div>
      </div>
    {/each}
  </div>
  {/if}

  {#if history && historyPages(history) > 1}
    <div class="pager">
      <button class="btn small" disabled={page <= 1} onclick={() => (page -= 1)}>{t('calendar.previous')}</button>
      <span class="dim">{t('pager.page', { page: history.page, pages: historyPages(history) })}</span>
      <button class="btn small" disabled={page >= historyPages(history)} onclick={() => (page += 1)}>{t('calendar.next')}</button>
    </div>
  {/if}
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
              <Icon name="file" size={16} />
            </button>
          {/if}
          {#if item.event === 'failed' && item.nzoId}
            <button class="btn small" disabled={busy[item.key]} onclick={() => act(item, sabRetry(item.instance, item.nzoId!), t('hist.retried', { name: item.title }))}>
              <Icon name="refresh" size={16} />{t('hist.retry')}
            </button>
            {#if inSab}
              <button class="btn small" disabled={busy[item.key]} onclick={() => act(item, sabMarkCompleted(item.instance, [item.nzoId!]), t('hist.markedCompleted', { name: item.title }))}>{t('hist.markCompleted')}</button>
            {/if}
          {:else if item.event === 'grabbed' && item.historyId}
            <button class="btn small" disabled={busy[item.key]} onclick={() => { failing = item; failOpen = true; }}>{t('hist.markFailed')}</button>
          {/if}
          {#if inSab && item.nzoId}
            <button class="btn small ghost" disabled={busy[item.key]} aria-label={t('hist.deleteItem', { name: item.title })} title={t('common.delete')} onclick={() => askDelete([item])}><Icon name="trash" size={16} /></button>
          {/if}
{/snippet}

<FieldPicker bind:open={optioning} title={t('hist.options')} options={historyFields} value={fields} onchange={setFields} />

<Dialog bind:open={infoOpen} title="{info?.title ?? ''} {info?.episode ?? ''}" wide>
  <dl class="details">
    {#each info ? historyDetails(info) : [] as d (d.label)}
      <dt>{d.label}</dt>
      <dd>{#if d.label === t('act.col.infoUrl') && safeLink(d.value)}<a href={safeLink(d.value)} target="_blank" rel="noreferrer noopener">{d.value}</a>{:else if d.label === t('act.col.published')}{whenText(d.value)}{:else}{d.value}{/if}</dd>
    {/each}
  </dl>
  <div class="actions"><button class="btn primary" onclick={() => (infoOpen = false)}>{t('common.close')}</button></div>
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

  section,
  .list {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--s3);
  }

  .filters .field {
    margin: 0;
  }

  .filters .btn {
    min-height: var(--tap);
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
    box-shadow: var(--lg-edge);
  }

  .meta {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--s1);
    min-width: 0;
  }

  .name {
    overflow-wrap: anywhere;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1) var(--s3);
    font-size: var(--fs-s);
  }

  .release {
    overflow-wrap: anywhere;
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

  .warning {
    color: var(--warn);
    font-size: var(--fs-s);
    overflow-wrap: anywhere;
  }

  .buttons {
    flex: none;
    margin-left: auto;
  }

  .pager {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--s3);
  }

  @media (max-width: 768px) {
    .row {
      flex-wrap: wrap;
      align-items: flex-start;
    }

    .meta {
      flex-basis: calc(100% - 40px - var(--s3));
    }

    .buttons {
      width: 100%;
      text-align: right;
    }

    .filters > .field {
      flex: 1 1 140px;
    }
  }
</style>
