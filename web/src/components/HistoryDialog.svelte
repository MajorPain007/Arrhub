<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { dateText } from '../lib/format.ts';
  import { historyRows, historyUrl, seasonLabel, type Episode, type HistoryRecord } from '../lib/detail.ts';
  import type { ArrType } from '../lib/wanted.ts';

  let { open = $bindable(false), type, instance, id, season, episodes }: { open?: boolean; type: ArrType; instance: string; id: number; season?: number; episodes: Episode[] } = $props();
  let records = $state<HistoryRecord[] | null>(null);
  let error = $state('');
  let rows = $derived(records && historyRows(records, episodes));

  $effect(() => {
    if (!open) return;
    records = null;
    error = '';
    const stop = new AbortController();
    request<HistoryRecord[]>('GET', historyUrl(type, instance, id, season), undefined, stop.signal).then(
      (r) => (records = r),
      (e) => !stop.signal.aborted && (error = messageOf(e)),
    );
    return () => stop.abort();
  });
</script>

<Dialog bind:open title={season === undefined ? t('detail.history') : `${t('detail.history')} - ${seasonLabel(season)}`} wide>
  {#if error}
    <Notice>{t('detail.historyFailed', { error })}</Notice>
  {:else if !rows}
    <Skeleton rows={3} />
  {:else}
    <div class="rows">
      {#each rows as h (h.id)}
        <div class="row">
          <span class="badge" class:err={h.event === t('detail.event.downloadFailed')}>{h.event}</span>
          <span class="name">{h.title}{#if h.detail} <span class="dim">{h.detail}</span>{/if}</span>
          <span class="dim date">{dateText(h.date)}</span>
        </div>
      {:else}
        <p>{t('detail.noHistory')}</p>
      {/each}
    </div>
  {/if}
  <div class="actions"><button class="btn" onclick={() => (open = false)}>{t('common.close')}</button></div>
</Dialog>

<style>
  .rows {
    display: flex;
    flex-direction: column;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) 0;
    border-bottom: 1px solid var(--line2);
  }

  .name {
    flex: 1 1 240px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .date {
    flex: none;
    font-size: var(--fs-s);
  }
</style>
