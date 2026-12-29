<script lang="ts">
  import Empty from '../components/Empty.svelte';
  import Menu from '../components/Menu.svelte';
  import MenuItem from '../components/MenuItem.svelte';
  import Notice from '../components/Notice.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import ChartCard from '../components/ChartCard.svelte';
  import Toolbar from '../components/Toolbar.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { numberText } from '../lib/format.ts';
  import { t } from '../lib/i18n.ts';
  import type { Instance } from '../lib/instances.ts';
  import { failureRate, isEmpty, statsPath, type Chart, type IndexerStat, type Stats } from '../lib/stats.ts';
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

  let charts = $derived.by((): Chart[] => {
    if (!stats) return [];
    const { indexers, userAgents, hosts } = stats;
    const per = (of: (s: IndexerStat) => number[]) => indexers.map((s) => ({ label: s.indexerName, values: of(s) }));
    return [
      { title: t('stats.responseTimes'), kind: 'columns', wide: true, stacked: true, series: [t('stats.averageQueries'), t('stats.averageGrabs')], rows: per((s) => [s.averageResponseTime, s.averageGrabResponseTime]) },
      { title: t('stats.failureRate'), kind: 'columns', wide: true, percent: true, rows: per((s) => [failureRate(s)]).filter((r) => r.values[0] > 0) },
      { title: t('stats.queries'), kind: 'columns', stacked: true, series: [t('stats.searchQueries'), t('stats.rss'), t('stats.auth')], rows: per((s) => [s.numberOfQueries, s.numberOfRssQueries, s.numberOfAuthQueries]) },
      { title: t('stats.grabs'), kind: 'columns', rows: per((s) => [s.numberOfGrabs - s.numberOfFailedGrabs]).filter((r) => r.values[0] > 0) },
      { title: t('stats.agentQueries'), kind: 'rows', rows: userAgents.map((s) => ({ label: s.userAgent, values: [s.numberOfQueries] })) },
      { title: t('stats.agentGrabs'), kind: 'rows', rows: userAgents.map((s) => ({ label: s.userAgent, values: [s.numberOfGrabs] })) },
      { title: t('stats.hostQueries'), kind: 'ring', rows: hosts.map((s) => ({ label: s.host, values: [s.numberOfQueries] })) },
      { title: t('stats.hostGrabs'), kind: 'ring', rows: hosts.map((s) => ({ label: s.host, values: [s.numberOfGrabs] })) },
    ];
  });
  const total = (of: (s: IndexerStat) => number) => (stats?.indexers ?? []).reduce((sum, s) => sum + of(s), 0);
  const count = (n: number) => numberText(n, 0);
</script>

<Toolbar label={t('menu.stats')} actions={[{ label: t('stats.refresh'), icon: 'refresh', onclick: load }]}>
  <Menu label={t('wanted.filter')} icon="filter" iconly>
    <MenuItem label={t('stats.allTime')} on={!from && !to} onclick={() => ((from = ''), (to = ''))} />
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
    <div><dt>{t('stats.totalQueries')}</dt><dd>{count(total((s) => s.numberOfQueries + s.numberOfRssQueries + s.numberOfAuthQueries))}</dd></div>
    <div><dt>{t('stats.totalGrabs')}</dt><dd>{count(total((s) => s.numberOfGrabs))}</dd></div>
    <div><dt>{t('stats.activeApps')}</dt><dd>{count(stats.userAgents.length)}</dd></div>
  </dl>
  {#if isEmpty(stats)}<Empty icon="inbox" text={t('stats.empty')} />{/if}
  <div class="charts">
    {#each charts as c}<ChartCard chart={c} />{/each}
  </div>
{/if}

<style>
  .totals {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 10px;
    margin: 0 0 10px;
  }

  .totals div {
    height: 150px;
    padding: 15px 25px;
    border-radius: 10px;
    background: var(--chart);
  }

  .totals dt {
    font-weight: 600;
  }

  .totals dd {
    margin: 0;
    font-size: 60px;
    font-weight: 500;
    line-height: 1.2;
  }

  .charts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr));
    gap: 15px 10px;
  }
</style>
