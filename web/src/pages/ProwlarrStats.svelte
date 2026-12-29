<script lang="ts">
  import Empty from '../components/Empty.svelte';
  import Menu from '../components/Menu.svelte';
  import Notice from '../components/Notice.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import StatBars from '../components/StatBars.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { numberText } from '../lib/format.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { barsOf, failuresOf, isEmpty, statsPath, type IndexerStat, type Stats } from '../lib/stats.ts';
  import { apiBase } from '../lib/system.ts';

  let { instance }: { instance: Instance } = $props();
  let from = $state('');
  let to = $state('');
  let stats = $state<Stats | null>(null);
  let error = $state('');
  let asked = 0;

  async function load() {
    const n = ++asked;
    try {
      const answer = await request<Stats>('GET', statsPath(apiBase(instance.id, instance.type), from, to));
      if (n !== asked) return;
      stats = answer;
      error = '';
    } catch (e) {
      if (n === asked) error = messageOf(e);
    }
  }

  $effect(() => {
    void [from, to];
    load();
  });

  let charts = $derived(
    stats
      ? [
          { title: t('stats.responseTimes'), bars: barsOf(stats.indexers, (s) => s.indexerName, (s) => s.averageResponseTime) },
          { title: t('stats.queries'), bars: barsOf(stats.indexers, (s) => s.indexerName, (s) => s.numberOfQueries) },
          { title: t('stats.grabs'), bars: barsOf(stats.indexers, (s) => s.indexerName, (s) => s.numberOfGrabs) },
          { title: t('stats.failures'), bars: barsOf(stats.indexers, (s) => s.indexerName, failuresOf) },
          { title: t('stats.agentQueries'), bars: barsOf(stats.userAgents, (s) => s.userAgent, (s) => s.numberOfQueries) },
          { title: t('stats.agentGrabs'), bars: barsOf(stats.userAgents, (s) => s.userAgent, (s) => s.numberOfGrabs) },
          { title: t('stats.hostQueries'), bars: barsOf(stats.hosts, (s) => s.host, (s) => s.numberOfQueries) },
          { title: t('stats.hostGrabs'), bars: barsOf(stats.hosts, (s) => s.host, (s) => s.numberOfGrabs) },
        ].filter((c) => c.bars.length > 0)
      : [],
  );
  const total = (of: (s: IndexerStat) => number) => (stats?.indexers ?? []).reduce((sum, s) => sum + of(s), 0);
  const count = (n: number) => numberText(n, 0);
</script>

<Toolbar label={t('menu.stats')} actions={[{ label: t('stats.refresh'), icon: 'refresh', onclick: load }]}>
  <Menu label={t('wanted.filter')} icon="filter" iconly>
    <button class="btn" class:primary={!from && !to} aria-pressed={!from && !to} onclick={() => ((from = ''), (to = ''))}>{t('stats.allTime')}</button>
    <label class="field"><span>{t('stats.from')}</span><input class="input" type="date" bind:value={from} max={to || undefined} /></label>
    <label class="field"><span>{t('stats.to')}</span><input class="input" type="date" bind:value={to} min={from || undefined} /></label>
  </Menu>
</Toolbar>

{#if error}
  <Notice>{t('stats.failed', { error })}</Notice>
{:else if !stats}
  <Skeleton rows={6} label={t('stats.loading')} />
{:else}
  <dl class="totals">
    <div><dt>{t('stats.activeIndexers')}</dt><dd>{count(stats.indexers.length)}</dd></div>
    <div><dt>{t('stats.totalQueries')}</dt><dd>{count(total((s) => s.numberOfQueries))}</dd></div>
    <div><dt>{t('stats.totalGrabs')}</dt><dd>{count(total((s) => s.numberOfGrabs))}</dd></div>
    <div><dt>{t('stats.activeApps')}</dt><dd>{count(stats.userAgents.length)}</dd></div>
  </dl>
  {#if isEmpty(stats)}<Empty icon="inbox" text={t('stats.empty')} />{/if}
  <div class="charts">
    {#each charts as c (c.title)}<StatBars title={c.title} bars={c.bars} />{/each}
  </div>
  {#if stats.indexers.length}
    <h3>{t('stats.table')}</h3>
    <div class="scrollx">
      <table class="list">
        <thead>
          <tr><th>{t('stats.indexer')}</th><th>{t('stats.response')}</th><th>{t('stats.grabResponse')}</th><th>{t('stats.queriesCol')}</th><th>{t('stats.rss')}</th><th>{t('stats.auth')}</th><th>{t('stats.grabsCol')}</th><th>{t('stats.failuresCol')}</th></tr>
        </thead>
        <tbody>
          {#each stats.indexers as s (s.indexerId)}
            <tr>
              <td data-label={t('stats.indexer')}>{s.indexerName}</td>
              <td data-label={t('stats.response')}>{count(s.averageResponseTime)}</td>
              <td data-label={t('stats.grabResponse')}>{count(s.averageGrabResponseTime)}</td>
              <td data-label={t('stats.queriesCol')}>{count(s.numberOfQueries)}</td>
              <td data-label={t('stats.rss')}>{count(s.numberOfRssQueries)}</td>
              <td data-label={t('stats.auth')}>{count(s.numberOfAuthQueries)}</td>
              <td data-label={t('stats.grabsCol')}>{count(s.numberOfGrabs)}</td>
              <td data-label={t('stats.failuresCol')}>{count(failuresOf(s))}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
{/if}

<style>
  .totals {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 10px;
    margin: 0 0 var(--s4);
  }

  .totals div {
    padding: var(--s4) var(--s5);
    border-radius: var(--radius);
    background: var(--glass-side);
    box-shadow: var(--lg-edge);
  }

  .totals dt {
    font-weight: 600;
  }

  .totals dd {
    margin: 0;
    font-size: 48px;
    line-height: 1.2;
  }

  .charts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    gap: var(--s5);
    margin-bottom: var(--s5);
  }

  h3 {
    margin: var(--s4) 0 var(--s2);
    font-size: var(--fs-m);
  }
</style>
