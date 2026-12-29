<script lang="ts">
  import { untrack } from 'svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Dialog from '../components/Dialog.svelte';
  import FieldPicker from '../components/FieldPicker.svelte';
  import Icon from '../components/Icon.svelte';
  import Menu from '../components/Menu.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { posterUrl, send } from '../lib/activity.ts';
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
    colorOf,
    dayKey, dayOf,
    displayLabel,
    displayStatus,
    displayStatuses,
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
  import { downloadsOf, movieDownload } from '../lib/facts.ts';
  import { dateText, dayText, firstWeekday, locale, weekdayText } from '../lib/format.ts';
  import { t } from '../lib/i18n.ts';
  import { icsOf } from '../lib/ics.ts';
  import type { Instance } from '../lib/instances.ts';
  import { read, write } from '../lib/pick.ts';
  import { live, watchQueue } from '../lib/queue.svelte.ts';
  import { hrefFor } from '../lib/router.ts';
  import { saveBlob } from '../lib/save.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instances, only }: { instances: Instance[] | null; only?: string } = $props();
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  let now = $state(new Date());
  let today = $derived(dayKey(now));
  let anchor = $state(untrack(() => midnight(now)));
  let view = $state<CalendarView>(storedView(read(calendarViewKey)));
  let monitoredOnly = $state(storedMonitoredOnly(read(calendarFilterKey)));
  let options = $state<CalendarOptions>(calendarOptions(read(calendarOptionsKey)));
  let selected = $state(untrack(() => today));
  let data = $state<Calendar | null>(null);
  let error = $state('');
  let optioning = $state(false);
  let ical = $state(false);
  let searching = $state(false);

  let ids = $derived((instances ?? []).filter((i) => (i.type === 'sonarr' || i.type === 'radarr') && (only ? i.id === only : !i.hideCalendar)).map((i) => i.id));
  let names = $derived(new Map(instances?.map((i) => [i.id, i.name])));
  let days = $derived(visibleDays(view, anchor, firstWeekday()));
  let inRange = $derived(new Set(days));
  let url = $derived(calendarUrl(days, only));
  let listed = $derived(shownItems(data?.items ?? [], monitoredOnly).filter((i) => inRange.has(dayOf(i))));
  let shown = $derived(options.collapse ? collapseEpisodes(listed) : listed);
  let byDays = $derived(byDay(shown));
  let title = $derived(titleOf(view, days, anchor));
  let agenda = $derived([...byDays].sort(([a], [b]) => a.localeCompare(b)));
  let missing = $derived(missingSearchCalls(listed));
  let missingCount = $derived(listed.filter((i) => i.status === 'missing').length);
  let weekdays = $derived(Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 7 + ((firstWeekday() + i) % 7)).toLocaleDateString(locale(), { weekday: 'short' })));
  const name = (id: string) => names.get(id) ?? id;
  const columns = $derived(view === 'week' || view === 'forecast');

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

  function titleOf(v: CalendarView, list: string[], at: Date) {
    const day = (key: string) => {
      const [y, m, d] = key.split('-').map(Number);
      return new Date(y, m - 1, d);
    };
    if (v === 'month' || v === 'agenda') return new Date(at.getFullYear(), at.getMonth(), 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
    if (v === 'day') return at.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return `${dayText(day(list[0]))} – ${dateText(day(list[6]))}`;
  }

  const step = (by: number) => (anchor = stepAnchor(view, anchor, by));

  function goToday() {
    now = new Date();
    anchor = midnight(now);
    selected = today;
  }

  function showView(next: CalendarView) {
    view = next;
    write(calendarViewKey, next);
  }

  function showMonitored(next: boolean) {
    monitoredOnly = next;
    write(calendarFilterKey, next);
  }

  function setOptions(keys: string[]) {
    options = Object.fromEntries(calendarOptionLabels().map((o) => [o.key, keys.includes(o.key)])) as CalendarOptions;
    write(calendarOptionsKey, options);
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

  function dayLabel(key: string) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  }

  function shortLabel(key: string) {
    const [y, m, d] = key.split('-').map(Number);
    return weekdayText(new Date(y, m - 1, d));
  }

  function statusOf(item: CalendarItem): DisplayStatus {
    const queue = live.queue?.items ?? [];
    const downloading = item.type === 'sonarr' ? downloadsOf(queue, item.instance, item.seriesId ?? 0).has(item.episode ?? '') : !!movieDownload(queue, item.instance, item.movieId ?? 0);
    return displayStatus(item, downloading, now);
  }

  const finales = ['series', 'season', 'midseason'];
  const finaleOf = (item: CalendarItem) => (item.finale ? t(finales.includes(item.finale) ? (`calendar.finale.${item.finale}` as 'calendar.finale.series') : 'calendar.finale') : '');
</script>

{#snippet marks(item: CalendarItem)}
  {#if options.finale && item.finale}<span class="mark" title={finaleOf(item)}>{finaleOf(item)}</span>{/if}
  {#if options.special && item.special}<span class="mark" title={t('calendar.special')}>{t('calendar.special')}</span>{/if}
  {#if options.cutoff && item.cutoffUnmet}<span class="mark" title={t('calendar.cutoffTitle')}>{t('calendar.cutoff')}</span>{/if}
{/snippet}

{#snippet chip(item: CalendarItem, link: boolean)}
  {@const status = statusOf(item)}
  <svelte:element this={link ? 'a' : 'span'} class="chip st-{status}" class:full={options.color} href={link ? hrefFor(calendarRoute(item)) : undefined} title="{item.title} · {displayLabel(status)}">
    <span class="ct">{item.title}</span>
    {#if item.kind === 'episode'}
      {#if options.info && item.episode}<span class="ci">{item.episode}{item.episodeTitle ? ` ${item.episodeTitle}` : ''}</span>{/if}
      {#if columns}<span class="ci">{timeRange(item)}</span>{/if}
    {:else}
      <span class="ci">{kindLabel(item.kind)}</span>
    {/if}
    {@render marks(item)}
  </svelte:element>
{/snippet}

{#snippet entry(item: CalendarItem)}
  {@const status = statusOf(item)}
  <a class="entry st-{status}" class:full={options.color} href={hrefFor(calendarRoute(item))}>
    <Poster src={posterUrl(item)} title={item.title} width="40px" />
    <div class="meta">
      <span class="name">
        <span class="swatch" style:background={colorOf(item.instance, ids)}></span>
        <span class="badge">{name(item.instance)}</span>
        {item.title}
        {#if options.info && item.episode}<span class="dim">{item.episode} {item.episodeTitle ?? ''}</span>{/if}
      </span>
      <span class="facts dim">
        <span>{kindLabel(item.kind)}</span>
        {#if item.kind === 'episode'}<span>{timeRange(item)}</span>{/if}
        {@render marks(item)}
      </span>
    </div>
    <span class="badge" class:ok={status === 'downloaded'} class:err={status === 'missing'}>{displayLabel(status)}</span>
  </a>
{/snippet}

<Toolbar
  label={t('title.calendar')}
  actions={[
    { label: t('calendar.ical'), icon: 'calendar', group: 0, onclick: () => (ical = true) },
    { label: t('calendar.rssSync'), icon: 'rss', group: 1, disabled: ids.length === 0, onclick: syncAll },
    { label: t('calendar.searchMissing'), icon: 'search', group: 1, disabled: missingCount === 0, onclick: () => (searching = true) },
    { label: t('calendar.options'), icon: 'settings', end: true, onclick: () => (optioning = true) },
  ]}
>
  <Menu label={t('calendar.filter')} icon="filter" iconly>
    <button class="btn" class:primary={!monitoredOnly} aria-pressed={!monitoredOnly} onclick={() => showMonitored(false)}>{t('calendar.all')}</button>
    <button class="btn" class:primary={monitoredOnly} aria-pressed={monitoredOnly} onclick={() => showMonitored(true)}>{t('calendar.monitoredOnly')}</button>
  </Menu>
</Toolbar>

<div class="page">
  <div class="bar">
    <div class="steps">
      <button class="btn" aria-label={t('calendar.previous')} onclick={() => step(-1)}><Icon name="chevron" size={16} /></button>
      <button class="btn" aria-label={t('calendar.next')} onclick={() => step(1)}><Icon name="chevron" size={16} /></button>
      <button class="btn" onclick={goToday}>{t('calendar.today')}</button>
    </div>
    <h2>{title}</h2>
    <div class="steps" role="group" aria-label={t('calendar.view')}>
      {#each calendarViews as v (v)}
        <button class="btn" class:primary={view === v} aria-pressed={view === v} onclick={() => showView(v)}>{t(`calendar.view.${v}`)}</button>
      {/each}
    </div>
  </div>

  {#if error}
    <Notice>{t('calendar.failed', { error })}</Notice>
  {/if}
  {#each data?.errors ?? [] as e (e.instance)}
    <Notice>{e.error}</Notice>
  {/each}

  {#if data === null && !error}
    <Skeleton rows={3} label={t('calendar.loading')} />
  {:else if view === 'month'}
    <div class="grid" role="grid" aria-label={title}>
      {#each weekdays as w (w)}<div class="weekday" role="columnheader">{w}</div>{/each}
      {#each days as day (day)}
        {@const items = byDays.get(day) ?? []}
        <button class="cell" class:out={day.slice(0, 7) !== dayKey(anchor).slice(0, 7)} class:today={day === today} class:selected={day === selected} onclick={() => (selected = day)} aria-label={t('calendar.dayEntries', { day: dayLabel(day), count: items.length })}>
          <span class="num">{Number(day.slice(8))}</span>
          <span class="dots">
            {#each items.slice(0, 3) as it (it.key)}{@render chip(it, false)}{/each}
            {#if items.length > 3}<span class="more dim">+{items.length - 3}</span>{/if}
            {#each items.slice(0, 5) as it (it.key)}<span class="dot st-{statusOf(it)}"></span>{/each}
          </span>
        </button>
      {/each}
    </div>
    <h3 class="dayhead">{dayLabel(selected)}</h3>
    {#each byDays.get(selected) ?? [] as item (item.key)}{@render entry(item)}{:else}<p class="dim">{t('calendar.nothingDay')}</p>{/each}
  {:else if columns}
    <div class="grid week" role="grid" aria-label={title}>
      {#each days as day (day)}
        <div class="col" class:today={day === today} role="gridcell">
          <span class="colhead">{shortLabel(day)}</span>
          {#each byDays.get(day) ?? [] as it (it.key)}{@render chip(it, true)}{/each}
        </div>
      {/each}
    </div>
  {:else if view === 'day'}
    {#each byDays.get(days[0]) ?? [] as item (item.key)}{@render entry(item)}{:else}<p class="dim">{t('calendar.nothingDay')}</p>{/each}
  {:else}
    {#each agenda as [day, items] (day)}
      <h3 class="dayhead">{dayLabel(day)}</h3>
      {#each items as item (item.key)}{@render entry(item)}{/each}
    {:else}
      <p class="dim">{t('calendar.nothingMonth')}</p>
    {/each}
  {/if}

  <div class="legend" aria-label={t('calendar.legend')}>
    {#each displayStatuses as key (key)}
      <span><span class="swatch st-{key}"></span>{displayLabel(key)}</span>
    {/each}
    {#if ids.length > 1}
      {#each ids as id (id)}<span><span class="swatch" style:background={colorOf(id, ids)}></span>{name(id)}</span>{/each}
    {/if}
  </div>
</div>

<FieldPicker bind:open={optioning} title={t('calendar.optionsTitle')} options={calendarOptionLabels()} value={calendarOptionLabels().filter((o) => options[o.key]).map((o) => o.key)} onchange={setOptions} />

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
    gap: var(--s3);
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
    font-size: var(--fs-xl);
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

  @media (max-width: 768px) {
    .bar h2 {
      flex: 1 1 100%;
      order: -1;
    }

    .steps .btn {
      padding: 0 var(--s2);
    }
  }

  .bar :global(svg) {
    transform: rotate(90deg);
  }

  .bar button:nth-of-type(2) :global(svg) {
    transform: rotate(-90deg);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s3);
    color: var(--dim);
    font-size: var(--fs-m);
  }

  .swatch {
    display: inline-block;
    width: 10px;
    height: 10px;
    margin-right: var(--s1);
    border-radius: 50%;
  }

  .st-downloaded {
    --st: var(--ok);
  }

  .st-downloading {
    --st: var(--dl);
  }

  .st-onair {
    --st: var(--warn);
  }

  .st-unaired {
    --st: var(--acc);
  }

  .st-unmonitored {
    --st: var(--dim);
  }

  .st-missing {
    --st: var(--err);
  }

  .legend .swatch {
    background: var(--st);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 1px;
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--line2);
    overflow: hidden;
  }

  .weekday {
    padding: var(--s1) var(--s2);
    background: var(--panel2);
    color: var(--dim);
    font-size: var(--fs-s);
    text-align: center;
  }

  .cell,
  .col {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    min-height: 92px;
    padding: var(--s1) var(--s2);
    border: 0;
    background: var(--glass);
    box-shadow: var(--lg-edge);
    color: var(--txt);
    font: inherit;
    text-align: left;
  }

  .cell {
    cursor: pointer;
  }

  .cell:hover {
    background: var(--panel2);
  }

  .cell.out {
    color: var(--dim);
    opacity: 0.6;
  }

  .cell.selected {
    outline: 2px solid var(--acc);
    outline-offset: -2px;
  }

  .col {
    min-height: 220px;
  }

  .colhead {
    color: var(--dim);
    font-size: var(--fs-s);
  }

  .num {
    font-size: var(--fs-m);
  }

  .today .num,
  .today .colhead {
    color: var(--acc);
    font-weight: 700;
  }

  .dots {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .chip {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 0 var(--s1);
    border-left: 3px solid var(--st, var(--line2));
    color: inherit;
    font-size: var(--fs-s);
    text-decoration: none;
  }

  .chip.full,
  .entry.full {
    background: color-mix(in srgb, var(--st) 28%, transparent);
  }

  .ct,
  .ci {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ci {
    color: var(--dim);
  }

  .mark {
    align-self: flex-start;
    padding: 0 var(--s1);
    border: 1px solid var(--st, var(--line2));
    border-radius: var(--radius);
    font-size: var(--fs-s);
  }

  .dot {
    display: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--st);
  }

  .more {
    font-size: var(--fs-s);
  }

  .dayhead {
    margin-top: var(--s2);
    font-size: var(--fs-l);
  }

  .entry {
    display: flex;
    align-items: center;
    color: inherit;
    text-decoration: none;
    gap: var(--s3);
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line2);
    border-left: 3px solid var(--st, var(--line2));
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
    gap: var(--s3);
    font-size: var(--fs-s);
  }

  @media (max-width: 768px) {
    .cell {
      flex-direction: column;
      align-items: center;
      min-height: 52px;
      padding: var(--s1);
    }

    .dots {
      flex-flow: row wrap;
      justify-content: center;
      gap: 3px;
    }

    .cell .chip,
    .more {
      display: none;
    }

    .dot {
      display: inline-block;
    }

    .grid.week {
      grid-template-columns: minmax(0, 1fr);
    }

    .col {
      min-height: 0;
    }

    .entry {
      flex-wrap: wrap;
    }

    .meta {
      flex-basis: calc(100% - 40px - var(--s3));
    }
  }
</style>
