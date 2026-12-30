<script lang="ts">
  import Icon from './Icon.svelte';
  import type { icons } from '../lib/icons.ts';

  let { label, icon, quiet = false, by, sort, ascending, onsort }: { label: string; icon?: keyof typeof icons; quiet?: boolean; by?: string; sort: string; ascending: boolean; onsort: (key: string) => void } = $props();
</script>

<th class={by} aria-sort={by && by === sort ? (ascending ? 'ascending' : 'descending') : undefined}>
  {#if by}<button type="button" class="sorter" title={icon && label} aria-label={icon && label} onclick={() => onsort(by)}>{#if icon}<Icon name={icon} size={14} />{:else}<span class:sr={quiet}>{label}</span>{/if}{#if by === sort}<span class="dir"><Icon name={ascending ? 'sortUp' : 'sortDown'} /></span>{/if}</button>{:else}{label}{/if}
</th>

<style>
  th {
    position: relative;
  }

  .sorter {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .sorter::after {
    position: absolute;
    inset: 0;
    content: '';
  }

  .dir {
    margin-left: 10px;
    vertical-align: -2px;
  }
</style>
