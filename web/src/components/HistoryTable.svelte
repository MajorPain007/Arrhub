<script lang="ts">
  import OptionsHead from './OptionsHead.svelte';
  import type { ComponentProps, Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import SortHead from './SortHead.svelte';
  import { episodeRoute, eventLabel, historyFieldText, historyFields, itemRoute, type HistoryItem } from '../lib/activity.ts';
  import { openEpisode } from '../lib/episode.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { hrefFor } from '../lib/router.ts';
  import { dayCell, whenText } from '../lib/system.ts';

  let {
    items,
    instances,
    only,
    fields,
    pick,
    sort,
    sorts,
    selected = $bindable(),
    onoptions,
    controls,
  }: { onoptions: () => void; items: HistoryItem[]; instances: Instance[] | null; only?: string; fields: string[]; pick: boolean; sort: Pick<ComponentProps<typeof SortHead>, 'sort' | 'ascending' | 'onsort'>; sorts: string[]; selected: Record<string, boolean>; controls: Snippet<[HistoryItem]> } = $props();

  let series = $derived(items.some((i) => i.type === 'sonarr'));
  let columns = $derived(historyFields.filter((f) => fields.includes(f.key) && (series || f.key !== 'episodeTitle')));
  const name = (id: string) => instances?.find((i) => i.id === id)?.name ?? id;
  const icons: Record<string, ComponentProps<typeof Icon>['name']> = { grabbed: 'grabbed', imported: 'download', completed: 'check', failed: 'grabbed', deleted: 'trash', renamed: 'sitemap' };
  const badged = ['quality', 'languages', 'formats'];
  const by = (key: string) => (sorts.includes(key) ? key : undefined);
  const eventIcon = (ev: string) => icons[ev] ?? 'file';
</script>

<table class="list">
  <thead>
    <tr>
      {#if pick}<th aria-label={t('act.select')}></th>{/if}
      <th aria-label={t('hist.event')}></th>
      {#if !only}<th>{t('logs.instance')}</th>{/if}
      <SortHead label={series ? t('act.col.series') : pick ? t('common.name') : t('act.col.movie')} by={by('title')} {...sort} />
      {#if series}<th>{t('act.col.episode')}</th>{/if}
      {#each columns as f (f.key)}<SortHead label={f.label} by={by(f.key)} {...sort} />{/each}
      <SortHead label={t('act.col.date')} by={by('date')} {...sort} />
      <OptionsHead {onoptions} />
    </tr>
  </thead>
  <tbody>
    {#each items as item (item.key)}
      {@const route = itemRoute(item)}
      {@const episode = episodeRoute(item)}
      <tr>
        {#if pick}<td>{#if item.nzoId}<input type="checkbox" aria-label={t('act.selectItem', { name: item.title })} bind:checked={selected[item.key]} />{/if}</td>{/if}
        <td><span class="event" class:err={item.event === 'failed'} role="img" aria-label={eventLabel(item.event)} title={item.message || eventLabel(item.event)}><Icon name={eventIcon(item.event)} size={14} /></span></td>
        {#if !only}<td class="nw" data-label={t('logs.instance')}>{name(item.instance)}</td>{/if}
        <td data-label={t('common.name')}>{#if route}<a class="link" href={hrefFor(route)}>{item.title}</a>{:else}{item.title}{/if}</td>
        {#if series}<td data-label={t('act.col.episode')}>{item.episode ?? ''}</td>{/if}
        {#each columns as f (f.key)}<td data-label={f.label} class:release={f.key === 'release'}>{#if f.key === 'episodeTitle' && episode}<a class="link" href={hrefFor(episode)} onclick={(e) => openEpisode(e, episode)}>{historyFieldText(item, f.key)}</a>{:else if badged.includes(f.key) && historyFieldText(item, f.key)}<span class="badge">{historyFieldText(item, f.key)}</span>{:else}{historyFieldText(item, f.key)}{/if}</td>{/each}
        <td data-label={t('act.col.date')} class="nw" title={whenText(item.time)}>{dayCell(item.time)}</td>
        <td class="acts">{@render controls(item)}</td>
      </tr>
    {/each}
  </tbody>
</table>

<style>
  .event {
    display: inline-flex;
    vertical-align: middle;
  }

  .event.err {
    color: var(--err);
  }

  .nw {
    white-space: nowrap;
  }

  td:not(.nw) {
    overflow-wrap: anywhere;
  }
</style>
