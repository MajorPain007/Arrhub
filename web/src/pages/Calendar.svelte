<script lang="ts">
  import { untrack } from 'svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Dialog from '../components/Dialog.svelte';
  import Icon from '../components/Icon.svelte';
  import Menu from '../components/Menu.svelte';
  import MenuItem from '../components/MenuItem.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { send } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import {
    byDay,
    calendarFilterKey,
    calendarOptionLabels,
    calendarOptions,
    calendarOptionsKey,
    calendarRoute,
    calendarUrl,
    calendarViewKey,
    calendarViews,
    collapseEpisodes,
    dayKey, dayOf,
    displayLabel,
    displayStatus,
    legendOf,
    kindLabel,
    missingSearchCalls,
    rssSyncCalls,
    shownItems,
    stepAnchor,
    storedMonitoredOnly,
    storedView,
    timeRange,
    visibleDays,
    type Calendar,
    type CalendarItem,
    type CalendarOptions,
    type CalendarView,
    type DisplayStatus,
  } from '../lib/calendar.ts';
  import { uiConfig, type UiConfig } from '../lib/applang.ts';
  import { optionsFor } from '../lib/config.ts';
  import { downloadsOf, movieDownload } from '../lib/facts.ts';
  import { openEpisode } from '../lib/episode.svelte.ts';
  import { dayName, firstWeekday, locale, longDateText, shortDateText, weekdayText } from '../lib/format.ts';
  import { t } from '../lib/i18n.ts';
  import { icsOf } from '../lib/ics.ts';
  import type { Instance } from '../lib/instances.ts';
  import { read, write } from '../lib/pick.ts';
  import { followFormats } from '../lib/locale.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { live, watchQueue } from '../lib/queue.svelte.ts';
  import { hrefFor } from '../lib/router.ts';
  import { apiBase } from '../lib/system.ts';
  import { saveBlob } from '../lib/save.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instances, only }: { instances: Instance[] | null; only?: string } = $props();
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  let now = $state(new Date());
  let today = $derived(dayKey(now));
  let anchor = $state(untrack(() => midnight(now)));
  const viewKey = untrack(() => (only ? `${calendarViewKey}.${only}` : calendarViewKey));
  let view = $state<CalendarView>(untrack(() => storedView(read(viewKey), narrow.on ? 'day' : instances?.find((i) => i.id === only)?.type === 'radarr' ? 'month' : 'week')));
  let monitoredOnly = $state(storedMonitoredOnly(read(calendarFilterKey)));
  let options = $state<CalendarOptions>(calendarOptions(read(calendarOptionsKey)));
  let selected = $state(untrack(() => today));
  let data = $state<Calendar | null>(null);
  let error = $state('');
  let optioning = $state(false);
  let ical = $state(false);
  let searching = $state(false);

  let ids = $derived((instances ?? []).filter((i) => (i.type === 'sonarr' || i.type === 'radarr') && (only ? i.id === only : !i.hideCalendar)).map((i) => i.id));
  let types = $derived([...new Set((instances ?? []).filter((i) => ids.includes(i.id)).map((i) => i.type as CalendarItem['type']))]);
  let app = $derived(only ? instances?.find((i) => i.id === only) : undefined);
  let names = $derived(new Map(instances?.map((i) => [i.id, i.name])));
  let days = $derived(visibleDays(view, anchor, firstWeekday()));
  let inRange = $derived(new Set(days));
  let url = $derived(calendarUrl(days, only));
  let listed = $derived(shownItems(data?.items ?? [], monitoredOnly).filter((i) => inRange.has(dayOf(i)) && (i.kind === 'episode' || options[i.kind])));
  let shown = $derived(options.collapse ? collapseEpisodes(listed) : listed);
  let byDays = $derived(byDay(shown));
  let title = $derived(titleOf(view, days, anchor));
  let agenda = $derived([...byDays].sort(([a], [b]) => a.localeCompare(b)));
  let missing = $derived(missingSearchCalls(listed));
  let missingCount = $derived(listed.filter((i) => i.status === 'missing').length);
  let weekdays = $derived(Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 7 + ((firstWeekday() + i) % 7)).toLocaleDateString(locale(), { weekday: narrow.on ? 'short' : 'long' })));
  const name = (id: string) => names.get(id) ?? id;
  let ui = $state<UiConfig | null>(null);
  let uiError = $state('');

  let latest = 0;

  $effect(() => watchQueue());

  $effect(() => {
    const timer = setInterval(() => (now = new Date()), 60000);
    return () => clearInterval(timer);
  });


  $effect(() => {
    const target = url;
    const mine = ++latest;
    data = null;
    error = '';
    request<Calendar>('GET', target)
      .then((fresh) => {
        if (mine !== latest) return;
        data = fresh;
        error = '';
      })
      .catch((e) => {
        if (mine === latest) error = messageOf(e);
      });
  });

  const dateOf = (key: string) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  function titleOf(v: CalendarView, list: string[], at: Date) {
    if (v === 'month') return new Date(at.getFullYear(), at.getMonth(), 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
    if (v === 'day') return longDateText(at);
    if (v === 'agenda' && app?.type !== 'radarr') return t('calendar.view.agenda');
    return `${shortDateText(dateOf(list[0]))} — ${shortDateText(dateOf(list[list.length - 1]))}`;
  }

  const headOf = (key: string) => (view === 'forecast' ? dayName(dateOf(key)) : view === 'day' ? dateOf(key).toLocaleDateString(locale(), { weekday: 'long' }) : weekdayText(dateOf(key)));

  const step = (by: number) => (anchor = stepAnchor(view, anchor, by));

  function goToday() {
    now = new Date();
    anchor = midnight(now);
    selected = today;
  }

  function showView(next: CalendarView) {
    view = next;
    write(viewKey, next);
  }

  function showMonitored(next: boolean) {
    monitoredOnly = next;
    write(calendarFilterKey, next);
  }

  function setOption(key: keyof CalendarOptions, on: boolean) {
    options = { ...options, [key]: on };
    write(calendarOptionsKey, options);
  }

  async function askOptions() {
    optioning = true;
    ui = null;
    uiError = '';
    if (!app) return;
    try {
      ui = await uiConfig(app);
    } catch (e) {
      uiError = messageOf(e);
    }
  }

  async function setUi(change: Partial<UiConfig>) {
    if (!app || !ui) return;
    try {
      ui = await request<UiConfig>('PUT', `${apiBase(app.id, app.type)}/config/ui/${ui.id}`, { ...ui, ...change });
      uiError = '';
      await followFormats(app, instances ?? []);
    } catch (e) {
      uiError = messageOf(e);
    }
  }

  async function syncAll() {
    const failed: string[] = [];
    for (const call of rssSyncCalls(ids)) {
      try {
        await send(call);
      } catch (e) {
        failed.push(messageOf(e));
      }
    }
    toast(failed.length ? t('calendar.rssFailed', { error: failed.join('; ') }) : t('calendar.rssStarted'));
  }

  async function searchMissing() {
    for (const call of missing) await send(call);
    toast(t('calendar.searchStarted', { count: missingCount }));
  }

  function download() {
    saveBlob(new Blob([icsOf(listed, new Date())], { type: 'text/calendar' }), 'arrhub-calendar.ics');
  }

  const dayLabel = (key: string) => longDateText(dateOf(key));

  function statusOf(item: CalendarItem): DisplayStatus {
    const queue = live.queue?.items ?? [];
    const downloading = item.type === 'sonarr' ? downloadsOf(queue, item.instance, item.seriesId ?? 0).has(item.episode ?? '') : !!movieDownload(queue, item.instance, item.movieId ?? 0);
    return displayStatus(item, downloading, now);
  }

  function open(e: MouseEvent, item: CalendarItem) {
    if (item.kind === 'episode' && item.episodeTitle !== undefined) openEpisode(e, calendarRoute(item));
  }

  const finales = ['series', 'season', 'midseason'];
  const finaleOf = (item: CalendarItem) => (item.finale ? t(finales.includes(item.finale) ? (`calendar.finale.${item.finale}` as 'calendar.finale.series') : 'calendar.finale') : '');
</script>

{#snippet marks(item: CalendarItem)}
  {#if options.cutoff && item.cutoffUnmet}<span class="mk warn" title={t('calendar.cutoffTitle')}><Icon name="grabbed" size={12} /></span>{/if}
  {#if item.premiere}<span class="mk info" title={t('calendar.premiereTitle')}><Icon name="premiere" size={12} /></span>{/if}
  {#if options.finale && item.finale}<span class="mk {item.finale === 'series' ? 'err' : 'warn'}" title={finaleOf(item)}><Icon name="stop" size={12} /></span>{/if}
  {#if options.special && item.special}<span class="mk pink" title={t('calendar.special')}><Icon name="info" size={12} /></span>{/if}
{/snippet}

{#snippet event(item: CalendarItem)}
  {@const status = statusOf(item)}
  <a class="event st-{status}" class:full={options.color} href={hrefFor(calendarRoute(item))} onclick={(e) => open(e, item)} title="{item.title} · {displayLabel(status, item.type)}">
    <span class="et"><span class="cut">{item.title}</span>{@render marks(item)}</span>
    {#if item.kind === 'episode'}
      {#if options.info && item.episode}<span class="ei"><span class="cut">{item.episodeTitle ?? ''}</span><span>{item.episode}</span></span>{/if}
      <span class="ei">{timeRange(item)}</span>
    {:else}
      {#if options.movieInfo && item.genres?.length}<span class="ei"><span class="cut">{item.genres.join(', ')}</span></span>{/if}
      <span class="ei"><span class="cut">{kindLabel(item.kind)}</span>{#if options.movieInfo && item.certification}<span>{item.certification}</span>{/if}</span>
    {/if}
  </a>
{/snippet}

{#snippet line(item: CalendarItem, day: string)}
  {@const status = statusOf(item)}
  <a class="line" href={hrefFor(calendarRoute(item))} onclick={(e) => open(e, item)} title={displayLabel(status, item.type)}>
    <strong>{day}</strong>
    {#if item.kind !== 'episode'}<span class="kind" title={kindLabel(item.kind)}><Icon name={item.kind === 'cinema' ? 'ticket' : item.kind === 'digital' ? 'file' : 'disc'} size={14} /><span class="sr">{kindLabel(item.kind)}</span></span>{/if}
    <span class="rest st-{status}">
      {#if item.kind === 'episode'}
        <span class="when">{timeRange(item)}</span>
        <span class="what">{item.title}</span>
        <span class="nr">{options.info ? item.episode : ''}</span>
        <span class="ep">{options.info ? (item.episodeTitle ?? '') : ''}{@render marks(item)}</span>
      {:else}
        <span class="what film">{item.title}</span>
        <span class="ep">{options.movieInfo ? (item.genres ?? []).slice(0, 2).join(', ') : ''}{@render marks(item)}</span>
      {/if}
    </span>
  </a>
{/snippet}

<Toolbar
  label={t('title.calendar')}
  actions={[
    { label: t('calendar.ical'), icon: 'calendar', group: 0, onclick: () => (ical = true) },
    { label: t('calendar.rssSync'), icon: 'rss', group: 1, disabled: ids.length === 0, onclick: syncAll },
    { label: t('calendar.searchMissing'), icon: 'search', group: 1, disabled: missingCount === 0, onclick: () => (searching = true) },
    { label: t('calendar.options'), icon: 'cells', end: true, onclick: askOptions },
  ]}
>
  <Menu label={t('calendar.filter')} icon="filter" iconly active={monitoredOnly}>
    <MenuItem label={t('calendar.all')} on={!monitoredOnly} onclick={() => showMonitored(false)} />
    <MenuItem label={t('calendar.monitoredOnly')} on={monitoredOnly} onclick={() => showMonitored(true)} />
  </Menu>
</Toolbar>

<div class="page">
  <div class="bar">
    <div class="steps">
      <button class="btn" aria-label={t('calendar.previous')} disabled={view === 'agenda'} onclick={() => step(-1)}><Icon name="previous" size={14} /></button>
      <button class="btn" aria-label={t('calendar.next')} disabled={view === 'agenda'} onclick={() => step(1)}><Icon name="forward" size={14} /></button>
      <button class="btn alone" disabled={view === 'agenda'} onclick={goToday}>{t('calendar.today')}</button>
    </div>
    <h2>{title}</h2>
    {#if narrow.on}
      <Menu label={t('calendar.view')} icon="view" iconly>
        {#each calendarViews as v (v)}<MenuItem label={t(`calendar.view.${v}`)} on={view === v} onclick={() => showView(v)} />{/each}
      </Menu>
    {:else}
      <div class="steps" role="group" aria-label={t('calendar.view')}>
        {#each calendarViews as v (v)}
          <button class="btn" aria-pressed={view === v} disabled={view === v} onclick={() => showView(v)}>{t(`calendar.view.${v}`)}</button>
        {/each}
      </div>
    {/if}
  </div>

  {#if error}
    <Notice>{`${t('calendar.failed')}: ${error}`}</Notice>
  {/if}
  {#each data?.errors ?? [] as e (e.instance)}
    <Notice>{e.error}</Notice>
  {/each}

  {#if data === null && !error}
    <Skeleton rows={3} label={t('common.loading')} />
  {:else if view === 'month' && narrow.on}
    <div class="grid" role="grid" aria-label={title}>
      {#each weekdays as w (w)}<div class="weekday" role="columnheader">{w}</div>{/each}
      {#each days as day (day)}
        {@const items = byDays.get(day) ?? []}
        <button class="cell" class:out={day.slice(0, 7) !== dayKey(anchor).slice(0, 7)} class:today={day === today} class:selected={day === selected} onclick={() => (selected = day)} aria-label={t('calendar.dayEntries', { day: dayLabel(day), count: items.length })}>
          <span class="num">{Number(day.slice(8))}</span>
          <span class="dots">{#each items.slice(0, 5) as it (it.key)}<span class="dot st-{statusOf(it)}"></span>{/each}</span>
        </button>
      {/each}
    </div>
    <h3>{dayLabel(selected)}</h3>
    {#each byDays.get(selected) ?? [] as item (item.key)}{@render event(item)}{:else}<p class="dim">{t('calendar.nothingDay')}</p>{/each}
  {:else if view === 'agenda'}
    <div>
      {#each agenda as [day, items] (day)}
        {#each items as item, n (item.key)}{@render line(item, n ? '' : dayLabel(day))}{/each}
      {:else}
        <p class="dim">{t('calendar.nothingMonth')}</p>
      {/each}
    </div>
  {:else}
    <div class="grid {view}" role="grid" aria-label={title}>
      {#if view === 'month'}{#each weekdays as w (w)}<div class="weekday" role="columnheader">{w}</div>{/each}{/if}
      {#each days as day (day)}
        <div class="day" class:out={view === 'month' && day.slice(0, 7) !== dayKey(anchor).slice(0, 7)} role="gridcell">
          {#if view === 'month'}<span class="num" class:today={day === today}>{Number(day.slice(8))}</span>{:else}<span class="weekday" class:today={day === today && view !== 'day'}>{headOf(day)}</span>{/if}
          {#each byDays.get(day) ?? [] as it (it.key)}{@render event(it)}{/each}
        </div>
      {/each}
    </div>
  {/if}

  <div class="legend" aria-label={t('calendar.legend')}>
    {#each types as type (type)}
      <div class="keys {type}">
        {#each legendOf(type) as l (l.status)}<span class="key st-{l.status}">{l.label}</span>{/each}
        {#if type === 'sonarr'}
          <span class="ico info" title={t('calendar.premiereTitle')}><Icon name="premiere" size={14} />{t('calendar.premiere')}</span>
          {#if options.finale}<span class="ico warn" title={t('calendar.finaleTitle')}><Icon name="stop" size={14} />{t('calendar.finale')}</span>{/if}
          {#if options.special}<span class="ico pink"><Icon name="info" size={14} />{t('calendar.special')}</span>{/if}
        {/if}
        {#if options.cutoff}<span class="ico warn"><Icon name="grabbed" size={14} />{t('calendar.cutoffTitle')}</span>{/if}
      </div>
    {/each}
  </div>
</div>

<Dialog bind:open={optioning} title={t('calendar.optionsTitle')}>
  {#if app}<h3 class="part">{t('calendar.local')}</h3>{/if}
  {#each calendarOptionLabels(types) as o (o.key)}
    <div class="field slim"><label class="check"><input type="checkbox" checked={options[o.key]} onchange={(e) => setOption(o.key, e.currentTarget.checked)} />{o.label}</label><small class="dim">{o.help}</small></div>
  {/each}
  {#if app}
    <h3 class="part">{t('calendar.global')}</h3>
    {#if uiError}<Notice>{uiError}</Notice>{/if}
    {#if ui}
      {@const current = ui}
      <label class="field slim">
        <span>{t('calendar.firstDay')}</span>
        <select class="input" value={current.firstDayOfWeek} onchange={(e) => setUi({ firstDayOfWeek: Number(e.currentTarget.value) })}>
          {#each [0, 1] as d (d)}<option value={d}>{new Date(2024, 0, 7 + d).toLocaleDateString(locale(), { weekday: 'long' })}</option>{/each}
        </select>
      </label>
      <label class="field slim">
        <span>{t('calendar.weekHeader')}</span>
        <select class="input" value={current.calendarWeekColumnHeader} onchange={(e) => setUi({ calendarWeekColumnHeader: e.currentTarget.value })}>
          {#each optionsFor('calendarWeekColumnHeader', app.type, current.calendarWeekColumnHeader) ?? [] as o (o.value)}<option value={o.value}>{o.name}</option>{/each}
        </select>
        <small class="dim">{t('calendar.weekHeaderHelp')}</small>
      </label>
      <label class="field slim">
        <span>{t('calendar.timeFormat')}</span>
        <select class="input" value={current.timeFormat} onchange={(e) => setUi({ timeFormat: e.currentTarget.value })}>
          {#each optionsFor('timeFormat', app.type, current.timeFormat) ?? [] as o (o.value)}<option value={o.value}>{o.name}</option>{/each}
        </select>
      </label>
    {/if}
  {/if}
  <div class="actions"><button class="btn" onclick={() => (optioning = false)}>{t('common.close')}</button></div>
</Dialog>

<ConfirmDialog bind:open={searching} title={t('calendar.searchTitle', { count: missingCount })} label={t('calendar.search')} onconfirm={searchMissing}>
  <p>{t('calendar.searchText', { count: missingCount })}</p>
</ConfirmDialog>

<Dialog bind:open={ical} title={t('calendar.icalTitle')}>
  <p>{t('calendar.icalText', { count: listed.length })}</p>
  <div class="actions">
    <button class="btn" onclick={() => (ical = false)}>{t('common.close')}</button>
    <button class="btn primary" disabled={listed.length === 0} onclick={download}><Icon name="download" size={16} />{t('calendar.download')}</button>
  </div>
</Dialog>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: calc(100dvh - var(--top, 120px) - 40px - var(--safe-bottom));
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
  }

  .bar h2 {
    flex: 1;
    min-width: 10ch;
    margin: 0;
    font-size: 18px;
    font-weight: 400;
    text-align: center;
  }

  .steps {
    display: flex;
  }

  .steps .btn {
    border-radius: 0;
  }

  .steps .btn + .btn {
    margin-left: -1px;
  }

  .steps .btn:first-child {
    border-radius: 4px 0 0 4px;
  }

  .steps .btn:last-child,
  .steps .btn:has(+ .alone) {
    border-radius: 0 4px 4px 0;
  }

  .steps .btn + .alone {
    margin-left: 5px;
    border-radius: 4px;
  }

  h3 {
    margin: 0;
    font-size: var(--fs-l);
  }

  .part {
    margin: 0 0 20px;
    padding-bottom: 5px;
    border-bottom: 1px solid var(--line3);
    font-size: 21px;
    font-weight: 400;
  }

  .part ~ .part {
    margin-top: 40px;
  }

  .st-downloaded {
    --st: var(--ok);
  }

  .st-downloading {
    --st: var(--dl);
  }

  .st-onair,
  .st-missingUnmonitored {
    --st: var(--warn);
  }

  .st-unaired {
    --st: var(--acc);
  }

  .st-unmonitored {
    --st: var(--idle);
  }

  .st-missing {
    --st: var(--err);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    border-right: 1px solid var(--grid);
  }

  .grid.day {
    grid-template-columns: minmax(0, 1fr);
  }

  .weekday {
    display: block;
    background: var(--day-head);
    line-height: 21.4px;
    text-align: center;
  }

  .weekday.today {
    background: var(--day-now);
  }

  .day {
    min-width: 0;
    min-height: 70px;
    border-bottom: 1px solid var(--grid);
    border-left: 1px solid var(--grid);
  }

  .day > .weekday {
    margin-left: -1px;
    border-bottom: 1px solid var(--grid);
  }

  .grid:is(.week, .forecast, .day) > .day {
    min-height: 99px;
    padding-bottom: 4px;
  }

  .num {
    display: block;
    padding-right: 5px;
    border-bottom: 1px solid var(--grid);
    line-height: 21.4px;
    text-align: right;
  }

  .num.today {
    background: var(--day-now);
  }

  .out .num {
    color: var(--dim);
  }

  .event {
    display: block;
    margin: 4px 1px 4px 2px;
    padding: 5px;
    border-bottom: 1px solid var(--grid);
    border-left: 4px solid var(--st);
    color: var(--event);
    text-decoration: none;
  }

  .event.full {
    background: color-mix(in srgb, var(--st) 40%, transparent);
  }

  .et,
  .ei {
    display: flex;
    gap: 5px;
    justify-content: space-between;
    min-width: 0;
    line-height: 21.4px;
  }

  .ei {
    color: var(--event-dim);
    font-size: 12px;
    line-height: 18.3px;
  }

  .cut {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mk {
    display: inline-flex;
    flex: none;
    align-items: center;
  }

  .et .mk:first-of-type {
    margin-left: auto;
  }

  .info > :global(svg),
  .mk.info {
    color: var(--acc);
  }

  .warn > :global(svg),
  .mk.warn {
    color: var(--warn);
  }

  .mk.err {
    color: var(--err);
  }

  .pink > :global(svg),
  .mk.pink {
    color: var(--pink);
  }

  .line {
    display: flex;
    padding: 5px;
    border-bottom: 1px solid var(--line);
    color: inherit;
    line-height: 21.4px;
    text-decoration: none;
  }

  .line:hover {
    background: var(--hover);
  }

  .line strong {
    flex: 0 0 250px;
  }

  .rest {
    display: flex;
    flex: 1;
    min-width: 0;
    padding-left: 6px;
    border-left: 4px solid var(--st);
  }

  .kind {
    flex: 0 0 45px;
  }

  .rest > .film {
    flex: 0 0 310px;
  }

  .rest > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .when {
    flex: 0 0 135px;
  }

  .what {
    flex: 0 1 310px;
    padding-right: 10px;
  }

  .nr {
    flex: 0 0 100px;
  }

  .ep {
    display: flex;
    flex: 1 1 0;
    gap: 5px;
    min-width: 0;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 40px;
    margin-top: auto;
    padding-top: 20px;
  }

  .keys {
    display: grid;
    grid-auto-columns: minmax(150px, auto);
    grid-auto-flow: column;
    grid-template-rows: auto auto;
    gap: 3px 6px;
    line-height: 21.4px;
  }

  .keys.radarr {
    grid-auto-columns: minmax(220px, auto);
  }

  .key {
    padding-left: 5px;
    border-left: 4px solid var(--st);
  }

  .ico {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--s1);
    min-height: 52px;
    padding: var(--s1);
    border: 0;
    border-bottom: 1px solid var(--grid);
    border-left: 1px solid var(--grid);
    background: none;
    color: var(--txt);
    font: inherit;
    cursor: pointer;
  }

  .cell .num {
    padding: 0;
    border: 0;
  }

  .cell.today .num {
    background: none;
    color: var(--acc);
    font-weight: 700;
  }

  .cell.selected {
    outline: 2px solid var(--acc);
    outline-offset: -2px;
  }

  .dots {
    display: flex;
    flex-flow: row wrap;
    justify-content: center;
    gap: 3px;
  }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--st);
  }

  @media (max-width: 768px) {
    .keys {
      grid-template: none / repeat(2, 150px);
      grid-auto-flow: row dense;
    }

    .keys.radarr {
      grid-template-columns: minmax(0, 1fr);
    }

    .keys > :nth-child(4n + 1),
    .keys > :nth-child(4n + 2) {
      grid-column: 1;
    }

    .bar {
      justify-content: space-between;
    }

    .bar h2 {
      flex: 1 1 100%;
      order: -1;
    }

    .steps .btn {
      padding: 0 var(--s2);
    }

    .grid:is(.week, .forecast) {
      grid-template-columns: minmax(0, 1fr);
    }

    .grid:is(.week, .forecast) > .day {
      min-height: 0;
    }

    .line {
      flex-direction: column;
    }

    .line strong {
      flex: none;
    }

    .rest {
      flex-wrap: wrap;
    }

  }
</style>
