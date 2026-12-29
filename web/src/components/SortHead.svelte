<script lang="ts">
  let { label, by, sort, ascending, onsort }: { label: string; by?: string; sort: string; ascending: boolean; onsort: (key: string) => void } = $props();
</script>

<th aria-sort={by && by === sort ? (ascending ? 'ascending' : 'descending') : undefined}>
  {#if by}<button type="button" class="sorter" onclick={() => onsort(by)}>{label}</button>{:else}{label}{/if}
</th>

<style>
  .sorter {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  [aria-sort] .sorter::after {
    content: " ▾";
  }

  [aria-sort='ascending'] .sorter::after {
    content: " ▴";
  }
</style>
