<script lang="ts">
  import { untrack } from 'svelte';
  import { t } from '../lib/i18n.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import Progress from './Progress.svelte';
  import ScoreCell from './ScoreCell.svelte';
  import Skeleton from './Skeleton.svelte';
  import { runtimeText } from '../lib/facts.ts';
  import { sizeText } from '../lib/format.ts';
  import { messageOf, request } from '../lib/api.ts';
  import { episodeHistoryUrl, episodeMarker, historyRows, markFailedCall, mediaSummary, type Episode, type EpisodeState, type HistoryRecord } from '../lib/detail.ts';
  import { formatRows } from '../lib/releases.ts';
  import { when } from '../lib/tokens.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { episodeCode } from '../lib/wanted.ts';

  let {
    open = $bindable(false),
    instance,
    series,
    episode,
    status,
    network,
    profile,
    scores = new Map(),
    busy,
    onmonitor,
    onsearch,
    oninteractive,
  }: {
    open?: boolean;
    instance: string;
    series: string;
    episode: Episode | null;
    status: EpisodeState | null;
    network: string;
    profile: string;
    scores?: Map<number, number>;
    busy: boolean;
    onmonitor: () => void;
    onsearch: () => void;
    oninteractive: () => void;
  } = $props();
  let tab = $state<'details' | 'history' | 'search'>('details');
  let records = $state<HistoryRecord[] | null>(null);
  let error = $state('');
  let failing = $state<number | null>(null);
  let confirming = $state(false);
  let rows = $derived(records && episode ? historyRows(records, [episode]) : null);
  let file = $derived(episode?.hasFile ? episode.episodeFile : undefined);
  let marker = $derived(episode ? episodeMarker(episode) : '');
  const tabs = ['details', 'history', 'search'] as const;

  async function loadHistory(stop?: AbortController) {
    if (!episode) return;
    try {
      const page = await request<{ records: HistoryRecord[] }>('GET', episodeHistoryUrl(instance, episode.id), undefined, stop?.signal);
      records = page.records;
    } catch (e) {
      if (!stop?.signal.aborted) error = messageOf(e);
    }
  }

  let id = $derived(episode?.id);

  $effect(() => {
    if (!open || !id) return;
    tab = 'details';
    records = null;
    error = '';
    const stop = new AbortController();
    untrack(() => void loadHistory(stop));
    return () => stop.abort();
  });

  function ask(id: number) {
    failing = id;
    confirming = true;
  }

  async function fail() {
    const call = markFailedCall(instance, failing!);
    await request(call.method, call.path);
    toast(t('episode.markedFailed'));
    await loadHistory();
  }

  const canFail = (event: string) => event === t('detail.event.grabbed') || event === t('detail.event.downloadFolderImported');
</script>

<Dialog bind:open title="{series} · {episode ? episodeCode(episode.seasonNumber, episode.episodeNumber) : ''} {episode?.title ?? ''}" wide>
  {#if episode}
    <div class="top">
      <button class="btn" aria-pressed={episode.monitored} disabled={busy} onclick={onmonitor}>
        <Icon name="bookmark" size={16} />{episode.monitored ? t('episode.monitored') : t('episode.notMonitored')}
      </button>
      {#if status}<span class="badge" class:ok={status.kind === 'downloaded'} class:err={status.kind === 'missing'}>{status.label}</span>{/if}
      {#if marker}<span class="badge">{marker}</span>{/if}
    </div>
    <div class="tabs" role="tablist" aria-label={t('episode.label')}>
      {#each tabs as key (key)}
        <button class="btn ghost" role="tab" aria-selected={tab === key} onclick={() => (tab = key)}>{t(`episode.tab.${key}`)}</button>
      {/each}
    </div>

    {#if tab === 'details'}
      <dl class="facts">
        <dt>{t('episode.airs')}</dt>
        <dd>{episode.airDateUtc ? when(episode.airDateUtc) : t('episode.tba')}{network ? ' ' + t('episode.on', { network }) : ''}</dd>
        <dt>{t('lib.col.profile')}</dt>
        <dd>{profile}</dd>
        {#if episode.runtime}<dt>{t('lib.col.runtime')}</dt><dd>{runtimeText(episode.runtime)}</dd>{/if}
        {#if episode.absoluteEpisodeNumber}<dt>{t('lib.epcol.absolute')}</dt><dd>{episode.absoluteEpisodeNumber}</dd>{/if}
      </dl>
      {#if episode.overview}<p>{episode.overview}</p>{/if}
      {#if status?.kind === 'downloading'}
        <Progress value={status.progress ?? 0} label={t('episode.downloadOf', { title: episode.title })} shine={status.label === t('calendar.status.downloading')} />
      {/if}
      {#if file}
        <h3>{t('lib.file')}</h3>
        <dl class="facts">
          <dt>{t('lib.col.path')}</dt><dd>{file.relativePath ?? ''}</dd>
          <dt>{t('act.col.quality')}</dt><dd>{file.quality?.quality?.name ?? t('lib.unknown')}</dd>
          <dt>{t('act.col.size')}</dt><dd>{sizeText(file.size ?? 0)}</dd>
          <dt>{t('episode.score')}</dt><dd><ScoreCell score={file.customFormatScore ?? 0} formats={formatRows(file.customFormats, scores)} /></dd>
          {#if file.languages?.length}<dt>{t('act.col.languages')}</dt><dd>{file.languages.map((l) => l.name).join(', ')}</dd>{/if}
          {#if file.releaseGroup}<dt>{t('act.col.group')}</dt><dd>{file.releaseGroup}</dd>{/if}
          {#if mediaSummary(file.mediaInfo)}<dt>{t('episode.mediaInfo')}</dt><dd>{mediaSummary(file.mediaInfo)}</dd>{/if}
        </dl>
      {/if}
    {:else if tab === 'history'}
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
              <span class="dim date">{when(h.date)}</span>
              {#if canFail(h.event)}<button class="btn small" disabled={busy} onclick={() => ask(h.id)}>{t('episode.markFailed')}</button>{/if}
            </div>
          {:else}
            <p class="dim">{t('detail.noHistory')}</p>
          {/each}
        </div>
      {/if}
    {:else}
      <div class="actions">
        <button class="btn primary" disabled={busy} onclick={onsearch}><Icon name="search" size={16} />{t('episode.autoSearch')}</button>
        <button class="btn" onclick={oninteractive}><Icon name="user" size={16} />{t('detail.interactive')}</button>
      </div>
    {/if}
  {/if}
</Dialog>

<ConfirmDialog bind:open={confirming} title={t('episode.markFailedAsk')} label={t('episode.markFailed')} danger onconfirm={fail}>
  <p>{t('episode.markFailedHint')}</p>
</ConfirmDialog>

<style>
  .top,
  .tabs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
  }

  .tabs {
    margin: var(--s3) 0;
    border-bottom: 1px solid var(--line2);
  }

  .tabs [aria-selected='true'] {
    color: var(--acc);
    box-shadow: inset 0 -2px var(--acc);
  }

  .top [aria-pressed='true'] {
    color: var(--acc);
  }

  .top [aria-pressed='true'] :global(svg) {
    fill: currentColor;
  }

  .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s1) var(--s4);
    margin: 0 0 var(--s3);
  }

  .facts dt {
    color: var(--dim);
  }

  .facts dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  h3 {
    margin: var(--s3) 0 var(--s2);
    font-size: var(--fs-m);
  }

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
