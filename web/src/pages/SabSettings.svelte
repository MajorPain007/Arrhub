<script lang="ts">
  import PageTools from '../components/PageTools.svelte';
  import PowerButton from '../components/PowerButton.svelte';
  import SabCategories from '../components/SabCategories.svelte';
  import SabForm from '../components/SabForm.svelte';
  import SabLog from '../components/SabLog.svelte';
  import SabRSS from '../components/SabRSS.svelte';
  import SabScheduling from '../components/SabScheduling.svelte';
  import SabServers from '../components/SabServers.svelte';
  import SabSorting from '../components/SabSorting.svelte';
  import SabStatus from '../components/SabStatus.svelte';
  import SectionNav from '../components/SectionNav.svelte';
  import type { Instance } from '../lib/instances.ts';
    import { pagesOf } from '../lib/settings.ts';

  let { instance, group, area }: { instance: Instance; group: 'settings' | 'system'; area?: string } = $props();
  let list = $derived(pagesOf('sabnzbd', group));
  let section = $derived(list.find((a) => a.key === area) ?? list[0]);
  let dirty = $state(false);
</script>

<PageTools label={section.label} settings={false} />
<SectionNav id={instance.id} {group} {list} current={section.key} bind:dirty />

{#if group === 'settings' && section.key === 'general'}
  <div class="restart"><PowerButton {instance} /></div>
{/if}

{#key section.key}
  {#if group === 'system'}
    {#if section.key === 'logs'}
      <SabLog id={instance.id} />
    {:else}
      <SabStatus app={instance} />
    {/if}
  {:else if section.key === 'servers'}
    <SabServers instance={instance.id} />
  {:else if section.key === 'categories'}
    <SabCategories instance={instance.id} />
  {:else if section.key === 'sorting'}
    <SabSorting instance={instance.id} />
  {:else if section.key === 'scheduling'}
    <SabScheduling instance={instance.id} />
  {:else if section.key === 'rss'}
    <SabRSS instance={instance.id} />
  {:else}
    <SabForm app={instance} area={section.key} bind:dirty />
  {/if}
{/key}

<style>
  .restart {
    display: flex;
    justify-content: flex-end;
    margin-bottom: var(--s2);
  }
</style>
