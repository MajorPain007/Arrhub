<script lang="ts">
  import { statusText } from '../lib/facts.ts';
  import { t } from '../lib/i18n.ts';
  import Notice from './Notice.svelte';
  import PowerButton from './PowerButton.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { sizeText } from '../lib/format.ts';
  import type { Instance } from '../lib/instances.ts';
  import { hrefFor } from '../lib/router.ts';
  import { queueCall, statsCall } from '../lib/sab.ts';

  type Stats = { total: number; month: number; week: number; day: number; servers: Record<string, { total: number; month: number; week: number; day: number }> };
  type Queue = { version: string; status: string; paused: boolean; speed: string; diskspace1_norm: string; diskspace2_norm: string; diskspacetotal1: string; diskspacetotal2: string; have_warnings: string; cache_size: string; quota: string; have_quota: boolean; left_quota: string };

  let { app }: { app: Instance } = $props();
  let instance = $derived(app.id);
  let queue = $state<Queue | null>(null);
  let stats = $state<Stats | null>(null);
  let error = $state('');

  async function load() {
    try {
      queue = (await request<{ queue: Queue }>('GET', queueCall(instance).path)).queue;
      stats = await request<Stats>('GET', statsCall(instance).path);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();
</script>

<div class="bar">
  <h2>{t('section.status')}</h2>
  <div class="actions"><PowerButton instance={app} /><PowerButton instance={app} power="shutdown" /></div>
</div>

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('section.status'), error })}</Notice>
{:else if !queue || !stats}
  <Skeleton rows={4} label={t('arr.loading', { name: t('section.status') })} />
{:else}
  <dl class="facts">
    <dt>{t('sys.version')}</dt><dd>{queue.version}</dd>
    <dt>{t('arr.status')}</dt><dd>{queue.paused ? t('sab.status.paused') : statusText(queue.status)}</dd>
    <dt>{t('sab.status.speed')}</dt><dd>{queue.speed}B/s</dd>
    <dt>{t('sab.status.freeTemp')}</dt><dd>{t('sab.status.of', { left: queue.diskspace1_norm, total: `${queue.diskspacetotal1} GB` })}</dd>
    <dt>{t('sab.status.freeDone')}</dt><dd>{t('sab.status.of', { left: queue.diskspace2_norm, total: `${queue.diskspacetotal2} GB` })}</dd>
    <dt>{t('sab.status.cache')}</dt><dd>{queue.cache_size}</dd>
    {#if queue.have_quota}<dt>{t('sab.status.quotaLeft')}</dt><dd>{t('sab.status.of', { left: queue.left_quota, total: queue.quota })}</dd>{/if}
    <dt>{t('sab.log.title')}</dt>
    <dd>{queue.have_warnings} <a href={hrefFor({ page: 'app', id: instance, area: 'system', sub: 'logs' })}>{t('sab.status.showWarnings')}</a></dd>
  </dl>

  <h3>{t('sab.status.downloaded')}</h3>
  <table class="list">
    <thead><tr><th>{t('sab.g.server')}</th><th>{t('sab.status.today')}</th><th>{t('sab.period.w')}</th><th>{t('sab.period.m')}</th><th>{t('sys.total')}</th></tr></thead>
    <tbody>
      {#each Object.entries(stats.servers) as [name, s] (name)}
        <tr>
          <td data-label={t('sab.g.server')}>{name}</td>
          <td data-label={t('sab.status.today')}>{sizeText(s.day)}</td>
          <td data-label={t('sab.period.w')}>{sizeText(s.week)}</td>
          <td data-label={t('sab.period.m')}>{sizeText(s.month)}</td>
          <td data-label={t('sys.total')}>{sizeText(s.total)}</td>
        </tr>
      {/each}
      <tr>
        <td data-label={t('sab.g.server')}><strong>{t('sab.status.allServers')}</strong></td>
        <td data-label={t('sab.status.today')}>{sizeText(stats.day)}</td>
        <td data-label={t('sab.period.w')}>{sizeText(stats.week)}</td>
        <td data-label={t('sab.period.m')}>{sizeText(stats.month)}</td>
        <td data-label={t('sys.total')}>{sizeText(stats.total)}</td>
      </tr>
    </tbody>
  </table>
  <p class="dim">{t('sab.status.logHint')}</p>
{/if}

<style>
  .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s1) var(--s4);
    margin-bottom: var(--s4);
  }

  dt {
    color: var(--dim);
  }

  h3 {
    margin: var(--s4) 0 var(--s2);
    font-size: var(--fs-m);
  }

  @media (max-width: 480px) {
    .facts {
      grid-template-columns: 1fr;
    }
  }
</style>
