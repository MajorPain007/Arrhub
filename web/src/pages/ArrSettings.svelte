<script lang="ts">
  import Backups from '../components/Backups.svelte';
  import Blocklist from '../components/Blocklist.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import ConfigArea from '../components/ConfigArea.svelte';
  import CustomFormats from '../components/CustomFormats.svelte';
  import LogView from '../components/LogView.svelte';
  import ProviderArea from '../components/ProviderArea.svelte';
  import QualityDefinitions from '../components/QualityDefinitions.svelte';
  import QualityProfiles from '../components/QualityProfiles.svelte';
  import RecordArea from '../components/RecordArea.svelte';
  import SystemInfo from '../components/SystemInfo.svelte';
  import Tasks from '../components/Tasks.svelte';
  import Updates from '../components/Updates.svelte';
  import type { Instance } from '../lib/instances.ts';
  import type { Area } from '../lib/providers.ts';
  import { hrefFor } from '../lib/router.ts';
  import { sectionsFor } from '../lib/settings.ts';

  let { instance, area = 'mediamanagement' }: { instance: Instance; area?: string } = $props();
  let list = $derived(sectionsFor(instance.type));
  let dirty = $state(false);
  let leaving = $state('');
  let leaveOpen = $state(false);
  let section = $derived(list.find((a) => a.key === area) ?? list[0]);

  function leave(e: MouseEvent, href: string) {
    if (!dirty) return;
    e.preventDefault();
    leaving = href;
    leaveOpen = true;
  }
</script>

<nav class="sections" aria-label="Settings sections">
  {#each list as a (a.key)}
    <a class="chip" href={hrefFor({ page: 'instance', id: instance.id, view: 'settings', area: a.key })} aria-current={a.key === section.key ? 'page' : undefined} onclick={(e) => leave(e, hrefFor({ page: 'instance', id: instance.id, view: 'settings', area: a.key }))}>{a.label}</a>
  {/each}
</nav>

{#key section.key}
  {#if section.kind === 'provider'}
    <ProviderArea {instance} area={section.key as Area} label={section.label} />
  {:else if section.kind === 'config'}
    <ConfigArea {instance} path={section.key} label={section.label} bind:dirty />
  {:else if section.kind === 'records'}
    <RecordArea {instance} section={section.key} label={section.label} />
  {:else if section.kind === 'qualityprofile'}
    <QualityProfiles {instance} />
  {:else if section.kind === 'qualitydefinition'}
    <QualityDefinitions {instance} bind:dirty />
  {:else if section.kind === 'system'}
    <SystemInfo {instance} />
  {:else if section.kind === 'tasks'}
    <Tasks {instance} />
  {:else if section.kind === 'logs'}
    <LogView {instance} />
  {:else if section.kind === 'backups'}
    <Backups {instance} />
  {:else if section.kind === 'updates'}
    <Updates {instance} />
  {:else if section.kind === 'blocklist'}
    <Blocklist {instance} />
  {:else}
    <CustomFormats {instance} />
  {/if}
{/key}

<ConfirmDialog bind:open={leaveOpen} title="Discard changes?" label="Discard" danger onconfirm={async () => {
    dirty = false;
    location.hash = leaving;
  }}>
  <p>The changes on this page are not saved.</p>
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
</style>
