<script lang="ts">
  import AutoTagging from '../components/AutoTagging.svelte';
  import Backups from '../components/Backups.svelte';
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
  import { leaveTarget } from '../lib/leave.ts';
  import { hrefFor } from '../lib/router.ts';
  import { sectionLabel, sectionsFor, systemSections } from '../lib/settings.ts';
  import { t } from '../lib/i18n.ts';

  let { instance, group, area }: { instance: Instance; group: 'settings' | 'system'; area?: string } = $props();
  let list = $derived(group === 'system' ? systemSections : sectionsFor(instance.type));
  let dirty = $state(false);
  let leaving = $state('');
  let leaveOpen = $state(false);
  let section = $derived(list.find((a) => a.key === area) ?? list[0]);

  function leave(e: MouseEvent) {
    const href = leaveTarget(e, dirty, location.hash);
    if (!href) return;
    e.preventDefault();
    leaving = href;
    leaveOpen = true;
  }
</script>

<svelte:window onclickcapture={leave} />

<nav class="sections" aria-label={t('nav.sections', { name: t(group === 'system' ? 'menu.system' : 'menu.settings') })}>
  {#each list as a (a.key)}
    {@const href = hrefFor({ page: 'app', id: instance.id, area: group, sub: a.key })}
    <a class="chip" {href} aria-current={a.key === section.key ? 'page' : undefined}>{sectionLabel(a)}</a>
  {/each}
</nav>

{#key section.key}
  {#if section.kind === 'provider'}
    <ProviderArea {instance} area={section.key as Area} label={sectionLabel(section)} bind:dirty />
  {:else if section.kind === 'config'}
    <ConfigArea {instance} path={section.key} label={sectionLabel(section)} bind:dirty />
  {:else if section.kind === 'records'}
    <RecordArea {instance} section={section.key} label={sectionLabel(section)} />
    {#if section.key === 'tag' && instance.type !== 'prowlarr'}<AutoTagging {instance} />{/if}
  {:else if section.kind === 'qualityprofile'}
    <QualityProfiles {instance} />
  {:else if section.kind === 'qualitydefinition'}
    <QualityDefinitions {instance} bind:dirty />
  {:else if section.kind === 'info'}
    <h2>{t('arr.tvdb')}</h2>
    <p>{t('arr.tvdbBefore')} <a href="https://www.thetvdb.com" target="_blank" rel="noopener noreferrer">{t('arr.tvdbLink')}</a>{t('arr.tvdbAfter')}</p>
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
  {:else}
    <CustomFormats {instance} />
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

  @media (min-width: 769px) {
    .sections {
      display: none;
    }
  }
</style>
