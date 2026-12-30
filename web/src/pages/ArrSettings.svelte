<script lang="ts">
  import AutoTagging from '../components/AutoTagging.svelte';
  import Backups from '../components/Backups.svelte';
  import ConfigArea from '../components/ConfigArea.svelte';
  import CustomFormats from '../components/CustomFormats.svelte';
  import LogView from '../components/LogView.svelte';
  import PageTools from '../components/PageTools.svelte';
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
  import { hrefFor } from '../lib/router.ts';
  import { pagesOf, sectionLabel } from '../lib/settings.ts';
  import { t, type Key } from '../lib/i18n.ts';
  import { parts } from '../lib/pagetools.svelte.ts';

  let { instance, group, area }: { instance: Instance; group: 'settings' | 'system'; area?: string } = $props();
  let list = $derived(pagesOf(instance.type, group));
  let dirty = $derived([...parts].some((part) => part().dirty));
  let page = $derived(list.find((p) => p.parts.some((s) => s.key === area)) ?? (group === 'system' ? list[0] : undefined));
</script>

<SectionNav id={instance.id} {group} {list} current={page?.key ?? ''} bind:dirty />
<PageTools label={page?.label ?? t('menu.settings')} settings={group === 'settings'} />

{#each page ? [] : list as p (p.key)}
  <div class="link"><a href={hrefFor({ page: 'app', id: instance.id, area: 'settings', sub: p.key })}>{p.label}</a></div>
  <p class="dim about">{t(`summary.${p.key}` as Key, { appName: instance.name })}</p>
{/each}

{#each page?.parts ?? [] as section (section.key)}
  {#if section.kind === 'provider'}
    <ProviderArea {instance} area={section.key as Area} label={sectionLabel(section)} />
  {:else if section.kind === 'config'}
    <ConfigArea {instance} path={section.key} label={sectionLabel(section)} />
  {:else if section.kind === 'records'}
    <RecordArea {instance} section={section.key} label={sectionLabel(section)} />
    {#if section.key === 'tag' && instance.type !== 'prowlarr'}<AutoTagging {instance} />{/if}
  {:else if section.kind === 'qualityprofile'}
    <QualityProfiles {instance} />
  {:else if section.kind === 'qualitydefinition'}
    <QualityDefinitions {instance} />
  {:else if section.kind === 'info'}
    <h2>{t('arr.tvdb')}</h2>
    <p>{t('arr.tvdbBefore')} <a href="https://www.thetvdb.com" target="_blank" rel="noopener noreferrer">{t('arr.tvdbLink')}</a>{t('arr.tvdbAfter')}</p>
  {:else if section.kind === 'system'}
    <SystemInfo {instance} />
  {:else if section.kind === 'tasks'}
    <Tasks {instance} />
  {:else if section.kind === 'logs'}
    <LogView {instance} only={section.key === 'logfiles' ? 'files' : 'table'} />
  {:else if section.kind === 'backups'}
    <Backups {instance} />
  {:else if section.kind === 'updates'}
    <Updates {instance} />
  {:else}
    <CustomFormats {instance} />
  {/if}
{/each}

<style>
  .link {
    font-size: 21px;
    line-height: 30px;
  }

  .link a {
    border-bottom: 1px solid var(--line3);
    color: var(--txt);
    text-decoration: none;
  }

  .link a:hover {
    border-color: currentColor;
    color: var(--app);
  }

  .about {
    margin: 10px 0 30px;
  }
</style>
