<script lang="ts">
  import OptionsHead from './OptionsHead.svelte';
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import Progress from './Progress.svelte';
  import { duration, fieldText, isPending, itemRoute, needsImport, queueFields, type QueueItem } from '../lib/activity.ts';
  import { statusText } from '../lib/facts.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { hrefFor } from '../lib/router.ts';

  type Sab = NonNullable<QueueItem['sab']>;

  let {
    items,
    instances,
    only,
    fields,
    selected = $bindable(),
    hold,
    onoptions,
    controls,
  }: { onoptions: () => void; items: QueueItem[]; instances: Instance[] | null; only?: string; fields: string[]; selected: Record<string, boolean>; hold: Snippet<[QueueItem, Sab]>; controls: Snippet<[QueueItem]> } = $props();

  let series = $derived(items.some((i) => i.type === 'sonarr'));
  let sab = $derived(items.every((i) => i.type === 'sabnzbd'));
  let columns = $derived(queueFields.filter((f) => fields.includes(f.key) && (series || f.key !== 'episodeTitle')));
  const name = (id: string) => instances?.find((i) => i.id === id)?.name ?? id;
  const paused = (item: QueueItem) => item.sab?.status.toLowerCase() === 'paused';
  const tipOf = (item: QueueItem, problem: boolean) => [problem ? t('overview.section.needs') : statusText(item.sab?.status ?? item.status), ...item.warnings].join('\n');

  function toggleAll() {
    const all = items.every((i) => selected[i.key]);
    for (const i of items) if (all) delete selected[i.key];
    else selected[i.key] = true;
  }
</script>

<table class="list">
  <thead>
    <tr>
      <th><input type="checkbox" checked={items.every((i) => selected[i.key])} onchange={toggleAll} aria-label={t('act.selectAllShown')} /></th>
      <th aria-label={t('act.col.status')}></th>
      {#if !only}<th>{t('logs.instance')}</th>{/if}
      <th>{series ? t('act.col.series') : sab ? t('common.name') : t('act.col.movie')}</th>
      {#if series}<th>{t('act.col.episode')}</th>{/if}
      {#each columns as f (f.key)}<th>{f.label}</th>{/each}
      <th>{t('act.col.progress')}</th>
      <OptionsHead {onoptions} />
    </tr>
  </thead>
  <tbody>
    {#each items as item (item.key)}
      {@const problem = needsImport(item)}
      {@const route = itemRoute(item)}
      {@const tip = tipOf(item, problem)}
      <tr>
        <td><input type="checkbox" bind:checked={selected[item.key]} {@attach () => () => delete selected[item.key]} aria-label={t('act.selectItem', { name: item.title })} /></td>
        <td><span class="alert" class:ok={!problem && !item.warnings.length} role="img" aria-label={tip} title={tip}><Icon name={problem || item.warnings.length ? 'alert' : paused(item) ? 'pause' : isPending(item) ? 'clock' : 'grabbed'} size={14} /></span></td>
        {#if !only}<td class="code" data-label={t('logs.instance')}>{name(item.instance)}</td>{/if}
        <td data-label={t('common.name')}>
          {#if route}<a class="link" href={hrefFor(route)}>{item.title}</a>{:else}{item.title}{/if}
          {#if item.warnings.length}
            <details class="messages">
              <summary>{t('act.importProblem', { count: item.warnings.length })}</summary>
              {item.warnings.join('\n')}
            </details>
          {/if}
        </td>
        {#if series}<td class="code" data-label={t('act.col.episode')}>{(item.episodes ?? []).join(', ')}</td>{/if}
        {#each columns as f (f.key)}
          <td data-label={f.label} class:path={f.key === 'outputPath' || f.key === 'release'}>{#if f.key === 'timeLeft'}{item.timeLeft > 0 ? duration(item.timeLeft) : '-'}{:else if f.key === 'quality' && fieldText(item, f.key)}<span class="badge">{fieldText(item, f.key)}</span>{:else}{fieldText(item, f.key)}{/if}</td>
        {/each}
        <td class="progress" data-label={t('act.col.progress')}><Progress value={item.progress} label={t('act.progressOf', { name: item.title })} /></td>
        <td class="acts">{#if item.sab}{@render hold(item, item.sab)}{/if}{@render controls(item)}</td>
      </tr>
    {/each}
  </tbody>
</table>

<style>
  .code {
    white-space: nowrap;
  }

  .alert {
    display: inline-flex;
    color: var(--warn);
    vertical-align: middle;
  }

  .alert.ok {
    color: inherit;
  }

  .messages {
    color: var(--warn);
    font-size: var(--fs-s);
    white-space: pre-line;
  }

  td {
    overflow-wrap: anywhere;
  }
</style>
