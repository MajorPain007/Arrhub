<script lang="ts">
  import ProviderArea from '../components/ProviderArea.svelte';
  import type { Instance } from '../lib/instances.ts';
  import { areas, type Area } from '../lib/providers.ts';
  import { hrefFor } from '../lib/router.ts';

  let { instance, area = 'indexer' }: { instance: Instance; area?: Area } = $props();
  let section = $derived(areas.find((a) => a.key === area) ?? areas[0]);
</script>

<nav class="sections" aria-label="Settings sections">
  {#each areas as a (a.key)}
    <a class="chip" href={hrefFor({ page: 'instance', id: instance.id, view: 'settings', area: a.key })} aria-current={a.key === section.key ? 'page' : undefined}>{a.label}</a>
  {/each}
</nav>

{#key section.key}
  <ProviderArea {instance} area={section.key} label={section.label} />
{/key}

<style>
  .sections {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-bottom: var(--s4);
  }

  .chip {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    padding: 0 var(--s3);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    color: var(--dim);
  }

  .chip[aria-current='page'] {
    border-color: var(--acc);
    color: var(--txt);
  }
</style>
