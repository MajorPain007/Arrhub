<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Notice from '../components/Notice.svelte';
  import Poster from '../components/Poster.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { posterUrl } from '../lib/activity.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { byDay, calendarFor, calendarRoute, calendarUrl, colorOf, dayKey, kindLabels, monthGrid, statusLabels, type Calendar, type CalendarItem } from '../lib/calendar.ts';
  import type { Instance } from '../lib/instances.ts';
  import { hrefFor } from '../lib/router.ts';

  let { instances, only }: { instances: Instance[] | null; only?: string } = $props();
  const today = new Date();
  let year = $state(today.getFullYear());
  let month = $state(today.getMonth());
  let view = $state<'month' | 'agenda'>('month');
  let selected = $state(dayKey(today));
  let data = $state<Calendar | null>(null);
  let error = $state('');

  let grid = $derived(monthGrid(year, month));
  let days = $derived(byDay(data?.items ?? []));
  let ids = $derived((instances ?? []).filter((i) => (i.type === 'sonarr' || i.type === 'radarr') && (!only || i.id === only)).map((i) => i.id));
  let names = $derived(new Map(instances?.map((i) => [i.id, i.name])));
  let title = $derived(new Date(year, month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }));
  let agenda = $derived([...days].filter(([d]) => grid.flat().some((c) => c.inMonth && c.day === d)).sort(([a], [b]) => a.localeCompare(b)));
  const name = (id: string) => names.get(id) ?? id;
  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  let latest = 0;

  $effect(() => {
    const url = calendarUrl(grid);
    const mine = ++latest;
    data = null;
    error = '';
    request<Calendar>('GET', url)
      .then((fresh) => {
        if (mine !== latest) return;
        data = only ? calendarFor(fresh, only) : fresh;
        error = '';
      })
      .catch((e) => {
        if (mine === latest) error = messageOf(e);
      });
  });

  function step(by: number) {
    const d = new Date(year, month + by, 1);
    year = d.getFullYear();
    month = d.getMonth();
  }

  function goToday() {
    year = today.getFullYear();
    month = today.getMonth();
    selected = dayKey(today);
  }

  function dayLabel(key: string) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  }

  function time(item: CalendarItem) {
    return new Date(item.date).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
</script>

{#snippet entry(item: CalendarItem)}
  <a class="entry" href={hrefFor(calendarRoute(item))}>
    <Poster src={posterUrl(item)} title={item.title} width="40px" />
    <div class="meta">
      <span class="name">
        <span class="swatch" style:background={colorOf(item.instance, ids)}></span>
        <span class="badge">{name(item.instance)}</span>
        {item.title}
        {#if item.episode}<span class="dim">{item.episode} {item.episodeTitle ?? ''}</span>{/if}
      </span>
      <span class="facts dim">
        <span>{kindLabels[item.kind]}</span>
        {#if item.kind === 'episode'}<span>{time(item)}</span>{/if}
      </span>
    </div>
    <span class="badge" class:ok={item.status === 'downloaded'} class:err={item.status === 'missing'}>{statusLabels[item.status]}</span>
  </a>
{/snippet}

<div class="page">
  <div class="bar">
    <button class="btn small" aria-label="Previous month" onclick={() => step(-1)}><Icon name="chevron" size={16} /></button>
    <h2>{title}</h2>
    <button class="btn small" aria-label="Next month" onclick={() => step(1)}><Icon name="chevron" size={16} /></button>
    <button class="btn small" onclick={goToday}>Today</button>
    <div class="tabs" role="tablist" aria-label="View">
      <button class="tab" role="tab" aria-selected={view === 'month'} onclick={() => (view = 'month')}>Month</button>
      <button class="tab" role="tab" aria-selected={view === 'agenda'} onclick={() => (view = 'agenda')}>Agenda</button>
    </div>
  </div>

  {#if error}
    <Notice>The calendar could not be loaded: {error}</Notice>
  {/if}
  {#each data?.errors ?? [] as e (e.instance)}
    <Notice>{e.error}</Notice>
  {/each}

  {#if ids.length > 1}
    <div class="legend">
      {#each ids as id (id)}<span><span class="swatch" style:background={colorOf(id, ids)}></span>{name(id)}</span>{/each}
    </div>
  {/if}

  {#if data === null && !error}
    <Skeleton rows={3} label="Loading the calendar…" />
  {:else if view === 'month'}
    <div class="grid" role="grid" aria-label={title}>
      {#each weekdays as w (w)}<div class="weekday" role="columnheader">{w}</div>{/each}
      {#each grid.flat() as cell (cell.day)}
        {@const items = days.get(cell.day) ?? []}
        <button class="cell" class:out={!cell.inMonth} class:today={cell.day === dayKey(today)} class:selected={cell.day === selected} onclick={() => (selected = cell.day)} aria-label="{dayLabel(cell.day)}, {items.length} entries">
          <span class="num">{Number(cell.day.slice(8))}</span>
          <span class="dots">
            {#each items.slice(0, 3) as it (it.key)}
              <span class="chip" style:border-color={colorOf(it.instance, ids)}>{it.title}</span>
            {/each}
            {#if items.length > 3}<span class="more dim">+{items.length - 3}</span>{/if}
            {#each items.slice(0, 5) as it (it.key)}<span class="dot" style:background={colorOf(it.instance, ids)}></span>{/each}
          </span>
        </button>
      {/each}
    </div>
    <h3 class="dayhead">{dayLabel(selected)}</h3>
    {#each days.get(selected) ?? [] as item (item.key)}{@render entry(item)}{:else}<p class="dim">Nothing on this day</p>{/each}
  {:else}
    {#each agenda as [day, items] (day)}
      <h3 class="dayhead">{dayLabel(day)}</h3>
      {#each items as item (item.key)}{@render entry(item)}{/each}
    {:else}
      <p class="dim">Nothing this month</p>
    {/each}
  {/if}
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    max-width: 1100px;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
  }

  .bar h2 {
    min-width: 10ch;
    text-align: center;
  }

  .bar :global(svg) {
    transform: rotate(90deg);
  }

  .bar button:nth-of-type(2) :global(svg) {
    transform: rotate(-90deg);
  }

  .tabs {
    display: flex;
    gap: var(--s1);
    margin-left: auto;
  }

  .tab {
    min-height: var(--tap);
    padding: 0 var(--s3);
    border: 0;
    border-bottom: 3px solid transparent;
    background: none;
    color: var(--dim);
    font: inherit;
    cursor: pointer;
  }

  .tab[aria-selected='true'] {
    border-bottom-color: var(--acc);
    color: var(--txt);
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

  .cell {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    min-height: 92px;
    padding: var(--s1) var(--s2);
    border: 0;
    background: var(--glass);
    box-shadow: var(--lg-edge);
    background-image: var(--lg-shine);
    color: var(--txt);
    font: inherit;
    text-align: left;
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

  .num {
    font-size: var(--fs-m);
  }

  .today .num {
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
    overflow: hidden;
    padding: 0 var(--s1);
    border-left: 3px solid;
    font-size: var(--fs-s);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dot {
    display: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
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
    border-radius: var(--radius);
    background: var(--glass);
    box-shadow: var(--lg-edge);
    background-image: var(--lg-shine);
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

    .chip,
    .more {
      display: none;
    }

    .dot {
      display: inline-block;
    }

    .tabs {
      margin-left: 0;
    }

    .entry {
      flex-wrap: wrap;
    }

    .meta {
      flex-basis: calc(100% - 40px - var(--s3));
    }
  }
</style>
