<script lang="ts">
  import type { ComponentProps, Snippet } from 'svelte';
  import SortHead from './SortHead.svelte';
  import { t } from '../lib/i18n.ts';
  import { hrefFor } from '../lib/router.ts';
  import { rowRoute, wantedSortKey, type ArrType, type WantedRow } from '../lib/wanted.ts';

  let {
    type,
    instance,
    rows,
    cells,
    columns,
    total,
    selected = $bindable(),
    sort,
    controls,
  }: { type: ArrType; instance: string; rows: WantedRow[]; cells: Map<number, Record<string, string>>; columns: { key: string; label: string }[]; total: number; selected: number[]; sort: Pick<ComponentProps<typeof SortHead>, 'sort' | 'ascending' | 'onsort'>; controls: Snippet<[WantedRow]> } = $props();

  let all = $derived(rows.every((r) => selected.includes(r.id)));
</script>

<table class="list">
  <thead>
    <tr>
      <th><input type="checkbox" checked={all} onchange={() => (selected = all ? [] : rows.map((r) => r.id))} aria-label={t('wanted.selectPage', { count: total })} /></th>
      <SortHead label={type === 'sonarr' ? t('act.col.series') : t('act.col.movie')} by={wantedSortKey(type, 'title')} {...sort} />
      {#if type === 'sonarr'}
        <th>{t('act.col.episode')}</th>
        <th>{t('act.col.episodeTitle')}</th>
      {/if}
      {#each columns as f (f.key)}<SortHead label={f.label} by={wantedSortKey(type, f.key)} {...sort} />{/each}
      <th aria-label={t('act.actions')}></th>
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
        {#each columns as f (f.key)}<td data-label={f.label}>{cells.get(row.id)?.[f.key] ?? ''}</td>{/each}
        <td class="acts">{@render controls(row)}</td>
      </tr>
    {/each}
  </tbody>
</table>
