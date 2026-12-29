<script lang="ts">
  import Icon from './Icon.svelte';
  import OptionsHead from './OptionsHead.svelte';
  import type { ComponentProps, Snippet } from 'svelte';
  import SortHead from './SortHead.svelte';
  import { t } from '../lib/i18n.ts';
  import { hrefFor } from '../lib/router.ts';
  import { rowRoute, wantedSortKey, type ArrType, type WantedCells, type WantedRow } from '../lib/wanted.ts';

  let {
    type,
    instance,
    rows,
    cells,
    columns,
    total,
    selected = $bindable(),
    sort,
    onoptions,
    controls,
  }: { onoptions: () => void; type: ArrType; instance: string; rows: WantedRow[]; cells: Map<number, WantedCells>; columns: { key: string; label: string }[]; total: number; selected: number[]; sort: Pick<ComponentProps<typeof SortHead>, 'sort' | 'ascending' | 'onsort'>; controls: Snippet<[WantedRow]> } = $props();

  let all = $derived(rows.every((r) => selected.includes(r.id)));
</script>

<table class="list">
  <thead>
    <tr>
      <th><input type="checkbox" checked={all} onchange={() => (selected = all ? [] : rows.map((r) => r.id))} aria-label={t('wanted.selectPage', { count: total })} /></th>
      <SortHead label={type === 'sonarr' ? t('wanted.seriesTitle') : t('wanted.movieTitle')} by={wantedSortKey(type, 'title')} {...sort} />
      {#if type === 'sonarr'}
        <th>{t('act.col.episode')}</th>
        <th>{t('act.col.episodeTitle')}</th>
      {/if}
      {#each columns as f (f.key)}<SortHead label={f.label} by={wantedSortKey(type, f.key)} {...sort} />{/each}
      <OptionsHead {onoptions} />
    </tr>
  </thead>
  <tbody>
    {#each rows as row (row.id)}
      <tr>
        <td><input type="checkbox" checked={selected.includes(row.id)} onchange={() => (selected = selected.includes(row.id) ? selected.filter((i) => i !== row.id) : [...selected, row.id])} aria-label={t('files.select', { name: `${row.title} ${row.detail}` })} /></td>
        <td data-label={t('common.name')}><a class="link" href={hrefFor(rowRoute(type, instance, row))}>{row.title}</a></td>
        {#if type === 'sonarr'}
          <td data-label={t('act.col.episode')}>{row.detail.slice(0, row.detail.indexOf(' '))}</td>
          <td data-label={t('act.col.episodeTitle')}>{row.detail.slice(row.detail.indexOf(' ') + 1)}</td>
        {/if}
        {#each columns as f (f.key)}<td class={f.key} data-label={f.label}>{#if f.key === 'status'}{@const cell = cells.get(row.id)}{#if cell?.state === 'quality'}<span class="badge">{cell.status}</span>{:else}<span title={cell?.status}><Icon name={cell?.state === 'grabbed' ? 'grabbed' : 'alert'} /><span class="sr">{cell?.status}</span></span>{/if}{:else}{cells.get(row.id)?.[f.key] ?? ''}{/if}</td>{/each}
        <td class="acts">{@render controls(row)}</td>
      </tr>
    {/each}
  </tbody>
</table>

<style>
  td.status {
    text-align: center;
  }
</style>
