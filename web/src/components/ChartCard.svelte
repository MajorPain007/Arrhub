<script lang="ts">
  import { numberText } from '../lib/format.ts';
  import { ringOf, ticksOf, type Chart } from '../lib/stats.ts';

  let { chart }: { chart: Chart } = $props();
  const text = (n: number) => numberText(n, Number.isInteger(n) ? 0 : 1);
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

  let rows = $derived([...chart.rows].sort((a, b) => sum(b.values) - sum(a.values)));
  let top = $derived(Math.max(0, ...rows.flatMap((r) => (chart.stacked ? [sum(r.values)] : r.values))));
  let ticks = $derived(ticksOf(top, chart.percent));
  let end = $derived(ticks.at(-1)!);
  let slices = $derived(ringOf(rows.map((r) => r.values[0])));
  let tip = $derived((r: Chart['rows'][number]) => r.values.map((v, n) => `${chart.series?.[n] ?? r.label}: ${text(v)}`).join('\n'));
</script>

<section class="chart" class:wide={chart.wide} class:flat={chart.kind === 'rows'}>
  <h3>{chart.title}</h3>
  {#if chart.series}<ul class="key">{#each chart.series as s, n (s)}<li><span class="c{n}"></span>{s}</li>{/each}</ul>{/if}
  {#if chart.kind === 'ring'}
    <svg viewBox="0 0 200 200" role="img" aria-label={rows.map((r) => `${r.label}: ${r.values[0]}`).join(', ')}>
      {#each slices as s, n (n)}<circle class="s{n % 3}" cx="100" cy="100" r="74" pathLength="100" stroke-dasharray="{s.size} {100 - s.size}" stroke-dashoffset={-s.start}><title>{rows[n].label}: {rows[n].values[0]}</title></circle>{/each}
    </svg>
    <ul class="key">{#each rows as r, n (r)}<li><span class="c{n % 3}"></span>{r.label}</li>{/each}</ul>
  {:else}
    <div class="plot">
      <div class="axis" aria-hidden="true">{#each ticks as v (v)}<span style:--at="{(v / end) * 100}%"><span>{text(v)}</span></span>{/each}</div>
      <ul class="columns">
        {#each rows as r (r)}
          <li title={tip(r)}>
            <span class="stack" class:beside={!chart.stacked}>{#each r.values as v, n (n)}<span class="c{chart.kind === 'rows' ? 1 : n}" style:--size="{(v / end) * 100}%"></span>{/each}</span>
            <span class="name">{r.label}<span class="sr"> {tip(r)}</span></span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</section>

<style>
  .chart {
    display: flex;
    flex-direction: column;
    height: 300px;
    padding: 15px 25px;
    border-radius: 10px;
    background: var(--chart);
    color: var(--dim);
    font-size: 12px;
  }

  .wide {
    grid-column: 1 / -1;
  }

  h3 {
    margin: 0;
    font-size: var(--fs);
    font-weight: 400;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    justify-content: center;
    margin: 8px 0;
  }

  .key li {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .key li > span {
    width: 40px;
    height: 12px;
  }

  .c0 {
    background: var(--chart1);
  }

  .c1 {
    background: var(--chart2);
  }

  .c2 {
    background: var(--chart3);
  }

  .plot {
    position: relative;
    flex: 1;
    min-height: 0;
    margin: 15px 0 25px 40px;
  }

  .axis {
    position: absolute;
    inset: 0;
  }

  .axis > span {
    position: absolute;
    right: 0;
    bottom: var(--at);
    left: 0;
    border-top: 1px solid var(--chart-line);
  }

  .axis > span > span {
    position: absolute;
    top: -9px;
    right: calc(100% + 10px);
  }

  .columns {
    position: absolute;
    inset: 0;
    display: flex;
  }

  .columns li {
    position: relative;
    display: flex;
    flex: 1;
    justify-content: center;
    min-width: 0;
  }

  .stack {
    display: flex;
    flex-direction: column-reverse;
    width: 72%;
    height: 100%;
  }

  .stack > span {
    height: var(--size);
  }

  .stack.beside {
    flex-direction: row;
    align-items: flex-end;
  }

  .stack.beside > span {
    flex: 1;
  }

  .name {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    left: 0;
    overflow: hidden;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .flat .plot {
    margin-left: 90px;
  }

  .flat .axis > span {
    top: 0;
    right: auto;
    bottom: 0;
    left: var(--at);
    border: 0;
    border-left: 1px solid var(--chart-line);
  }

  .flat .axis > span > span {
    top: calc(100% + 6px);
    right: auto;
    left: 0;
    transform: translateX(-50%);
  }

  .flat .columns {
    flex-direction: column;
  }

  .flat .columns li {
    align-items: center;
    justify-content: flex-start;
  }

  .flat .stack.beside {
    width: 100%;
    height: 72%;
  }

  .flat .stack.beside > span {
    flex: none;
    width: var(--size);
    height: 100%;
  }

  .flat .name {
    top: auto;
    right: calc(100% + 10px);
    left: -90px;
    text-align: right;
  }

  svg {
    flex: 1;
    min-height: 0;
    transform: rotate(-90deg);
  }

  circle {
    fill: none;
    stroke-width: 48;
  }

  .s0 {
    stroke: var(--chart1);
  }

  .s1 {
    stroke: var(--chart2);
  }

  .s2 {
    stroke: var(--chart3);
  }
</style>
