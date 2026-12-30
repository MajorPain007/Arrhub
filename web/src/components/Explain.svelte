<script lang="ts">
  import Icon from './Icon.svelte';
  import Popover from './Popover.svelte';
  import { explain, type Topic } from '../lib/explain.ts';

  let { topic }: { topic: Topic } = $props();
  let { title, rows } = $derived(explain(topic));
</script>

<Popover label={title} {title}>
  {#snippet trigger()}<Icon name="info" size={12} />{/snippet}
  <span class="rows">{#each rows as r, i (i)}<strong>{r.term}</strong><span>{r.text}</span>{/each}</span>
</Popover>

<style>
  .rows {
    display: block;
    text-align: left;
  }

  .rows > * {
    display: block;
  }

  .rows > span:not(:last-child) {
    margin-bottom: 10px;
  }
</style>
