<script lang="ts">
  import type { ComponentProps, Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { eventLabel, historyFieldText, historyFields, historyRoute, type HistoryItem } from '../lib/activity.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { hrefFor } from '../lib/router.ts';
  import { when } from '../lib/tokens.ts';

  let {
    items,
    instances,
    only,
    fields,
    pick,
    selected = $bindable(),
    controls,
  }: { items: HistoryItem[]; instances: Instance[] | null; only?: string; fields: string[]; pick: boolean; selected: Record<string, boolean>; controls: Snippet<[HistoryItem]> } = $props();

  let series = $derived(items.some((i) => i.type === 'sonarr'));
  let columns = $derived(historyFields.filter((f) => fields.includes(f.key) && (series || f.key !== 'episodeTitle')));
  const name = (id: string) => instances?.find((i) => i.id === id)?.name ?? id;
  const icons: Record<string, ComponentProps<typeof Icon>['name']> = { grabbed: 'download', imported: 'inbox', completed: 'check', failed: 'alert', deleted: 'trash', renamed: 'edit' };
  const eventIcon = (ev: string) => icons[ev] ?? 'file';
</script>

<table class="list">
  <thead>
    <tr>
      {#if pick}<th aria-label={t('act.select')}></th>{/if}
      <th aria-label={t('hist.event')}></th>
      {#if !only}<th>{t('logs.instance')}</th>{/if}
      <th>{series ? t('act.col.series') : pick ? t('common.name') : t('act.col.movie')}</th>
      {#if series}<th>{t('act.col.episode')}</th>{/if}
      {#each columns as f (f.key)}<th>{f.label}</th>{/each}
      <th>{t('act.col.date')}</th>
      <th aria-label={t('act.actions')}></th>
    </tr>
  </thead>
  <tbody>
    {#each items as item (item.key)}
      {@const route = historyRoute(item)}
      <tr>
        {#if pick}<td>{#if item.nzoId}<input type="checkbox" aria-label={t('act.selectItem', { name: item.title })} bind:checked={selected[item.key]} />{/if}</td>{/if}
        <td><span class="event" class:err={item.event === 'failed'} role="img" aria-label={eventLabel(item.event)} title={item.message || eventLabel(item.event)}><Icon name={eventIcon(item.event)} size={18} /></span></td>
        {#if !only}<td data-label={t('logs.instance')}>{name(item.instance)}</td>{/if}
        <td data-label={t('common.name')}>{#if route}<a class="link" href={hrefFor(route)}>{item.title}</a>{:else}{item.title}{/if}</td>
        {#if series}<td data-label={t('act.col.episode')}>{item.episode ?? ''}</td>{/if}
        {#each columns as f (f.key)}<td data-label={f.label} class:release={f.key === 'release'}>{historyFieldText(item, f.key)}</td>{/each}
        <td data-label={t('act.col.date')} class="nw">{when(item.time)}</td>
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
