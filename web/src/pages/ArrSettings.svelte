<script lang="ts">
  import AutoTagging from '../components/AutoTagging.svelte';
  import Backups from '../components/Backups.svelte';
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
  import SectionNav from '../components/SectionNav.svelte';
  import type { Instance } from '../lib/instances.ts';
  import type { Area } from '../lib/providers.ts';
  import { sectionLabel, sectionsFor, systemSections } from '../lib/settings.ts';
  import { t } from '../lib/i18n.ts';

  let { instance, group, area }: { instance: Instance; group: 'settings' | 'system'; area?: string } = $props();
  let list = $derived(group === 'system' ? systemSections : sectionsFor(instance.type));
  let dirty = $state(false);
  let section = $derived(list.find((a) => a.key === area) ?? list[0]);
</script>

<SectionNav id={instance.id} {group} {list} current={section.key} bind:dirty />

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
