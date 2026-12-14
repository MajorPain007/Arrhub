<script lang="ts">
  import { numberText } from '../lib/format.ts';
  import type { Bar } from '../lib/stats.ts';

  let { title, bars }: { title: string; bars: Bar[] } = $props();
</script>

<section class="chart">
  <h3>{title}</h3>
  <ul>
    {#each bars as b, i (i)}
      <li>
        <span class="name">{b.label}</span>
        <span class="track"><span class="fill" style:width="{b.width}%"></span></span>
        <span class="num">{numberText(b.value, 0)}</span>
      </li>
    {/each}
  </ul>
</section>

<style>
  .chart {
    min-width: 0;
  }

  h3 {
    margin: 0 0 var(--s2);
    font-size: var(--fs-m);
  }

  ul {
    display: grid;
    gap: var(--s2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) auto;
    align-items: center;
    gap: var(--s2);
  }

  .name {
    overflow-wrap: anywhere;
  }

  .track {
    height: 10px;
    border-radius: var(--radius);
    background: var(--line2);
    overflow: hidden;
  }

  .fill {
    display: block;
    height: 100%;
    border-radius: var(--radius);
    background: var(--acc);
  }

  .num {
    font-variant-numeric: tabular-nums;
    text-align: end;
  }
</style>
