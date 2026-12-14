<script lang="ts">
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import SabCategories from '../components/SabCategories.svelte';
  import SabForm from '../components/SabForm.svelte';
  import SabLog from '../components/SabLog.svelte';
  import SabRSS from '../components/SabRSS.svelte';
  import SabRestart from '../components/SabRestart.svelte';
  import SabScheduling from '../components/SabScheduling.svelte';
  import SabServers from '../components/SabServers.svelte';
  import SabSorting from '../components/SabSorting.svelte';
  import SabStatus from '../components/SabStatus.svelte';
  import type { Instance } from '../lib/instances.ts';
  import { t } from '../lib/i18n.ts';
  import { hrefFor } from '../lib/router.ts';
  import { sabSections, sabSystem, sectionLabel } from '../lib/settings.ts';

  let { instance, group, area }: { instance: Instance; group: 'settings' | 'system'; area?: string } = $props();
  let list = $derived(group === 'system' ? sabSystem : sabSections);
  let section = $derived(list.find((a) => a.key === area) ?? list[0]);
  let dirty = $state(false);
  let leaving = $state('');
  let leaveOpen = $state(false);

  function leave(e: MouseEvent, href: string) {
    if (!dirty) return;
    e.preventDefault();
    leaving = href;
    leaveOpen = true;
  }
</script>

<nav class="sections" aria-label={t('nav.sections', { name: t(group === 'system' ? 'menu.system' : 'menu.settings') })}>
  {#each list as a (a.key)}
    {@const href = hrefFor({ page: 'app', id: instance.id, area: group, sub: a.key })}
    <a class="chip" {href} aria-current={a.key === section.key ? 'page' : undefined} onclick={(e) => leave(e, href)}>{sectionLabel(a)}</a>
  {/each}
</nav>

{#if group === 'settings'}
  <div class="restart"><SabRestart instance={instance.id} /></div>
{/if}

{#key section.key}
  {#if group === 'system'}
    {#if section.key === 'logs'}
      <SabLog id={instance.id} />
    {:else}
      <SabStatus instance={instance.id} />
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
    <SabForm instance={instance.id} area={section.key} bind:dirty />
  {/if}
{/key}

<ConfirmDialog bind:open={leaveOpen} title={t('arr.discardTitle')} label={t('arr.discard')} danger onconfirm={async () => {
    dirty = false;
    location.hash = leaving;
  }}>
  <p>{t('arr.leaveText')}</p>
</ConfirmDialog>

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

  .restart {
    display: flex;
    justify-content: flex-end;
    margin-bottom: var(--s2);
  }

  @media (min-width: 769px) {
    .sections {
      display: none;
    }
  }
</style>
