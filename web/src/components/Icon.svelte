<script lang="ts">
  import { icons, type IconName } from '../lib/icons.ts';

  let { name, size = 14 }: { name: IconName; size?: number } = $props();
  let icon = $derived(icons[name].icon);
</script>

<svg viewBox="0 0 {icon[0]} {icon[1]}" height={size} width={(size * icon[0]) / icon[1]} fill="currentColor" aria-hidden="true">{#each [icon[4]].flat() as d (d)}<path {d} />{/each}</svg>

<style>
  svg {
    flex: none;
  }
</style>
