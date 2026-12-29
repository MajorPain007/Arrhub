<script lang="ts">
  import AppLink from './AppLink.svelte';
  import Notice from './Notice.svelte';
  import PowerButton from './PowerButton.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Health } from '../lib/health.ts';
  import type { Instance } from '../lib/instances.ts';
  import { sizeText } from '../lib/format.ts';
  import { apiBase, appLinks, hasDisks, whenText } from '../lib/system.ts';
  import { t } from '../lib/i18n.ts';
  import { look } from '../lib/look.svelte.ts';

  type Disk = { path: string; label: string; freeSpace: number; totalSpace: number };

  let { instance }: { instance: Instance } = $props();
  let base = $derived(apiBase(instance.id, instance.type));

  let status = $state<Record<string, unknown> | null>(null);
  let health = $state<Health[]>([]);
  let disks = $state<Disk[]>([]);
  let error = $state('');

  async function load() {
    try {
      [status, health, disks] = await Promise.all([
        request<Record<string, unknown>>('GET', `${base}/system/status`),
        request<Health[]>('GET', `${base}/health`),
        hasDisks(instance.type) ? request<Disk[]>('GET', `${base}/diskspace`) : [],
      ]);
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  let rows = $derived(
    status
      ? [
          [t('sys.version'), status.version],
          [t('sys.package'), status.packageVersion],
          [t('sys.branch'), status.branch],
          [t('sys.started'), whenText(status.startTime as string)],
          [t('sys.runtime'), `${status.runtimeName ?? ''} ${status.runtimeVersion ?? ''}`.trim()],
          [t('sys.os'), `${status.osName ?? ''} ${status.osVersion ?? ''}`.trim()],
          [t('sys.database'), `${status.databaseType ?? ''} ${status.databaseVersion ?? ''}`.trim()],
          [t('sys.docker'), t(status.isDocker ? 'arr.yes' : 'arr.no')],
          [t('sys.appData'), status.appData],
        ].filter((r) => r[1])
      : [],
  );
</script>

{#if !look.arr}
<div class="bar">
  <h2>{t('menu.system')}</h2>
  <div class="actions"><PowerButton {instance} /><PowerButton {instance} power="shutdown" /></div>
</div>
{/if}

{#if error}
  <Notice>{t('sys.infoFailed', { error })}</Notice>
{:else if !status}
  <Skeleton rows={5} label={t('sys.loading')} />
{:else}
  <h3>{t('sys.health')}</h3>
  {#if health.length === 0}
    <Notice kind="ok">{t('sys.noIssues')}</Notice>
  {:else}
    <ul class="issues">
      {#each health as h, i (i)}
        <li class:err={h.type.toLowerCase() === 'error'}>
          <span class="badge" class:err={h.type.toLowerCase() === 'error'}>{h.type}</span>
          {h.message}
          {#if h.wikiUrl}<AppLink href={h.wikiUrl} text={t('common.more')} />{/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if look.arr}
    {@render diskList()}
    {@render about()}
    <h3>{t('sys.moreInfo')}</h3>
    <dl class="facts">
      {#each appLinks(instance.type) as [k, url] (k)}<dt>{t(`sys.link.${k}`)}</dt><dd><AppLink href={url} text={url.replace('https://', '')} /></dd>{/each}
    </dl>
    <div class="actions"><PowerButton {instance} /><PowerButton {instance} power="shutdown" /></div>
  {:else}
    {@render about()}
    {@render diskList()}
  {/if}
{/if}

{#snippet about()}
  <h3>{t(look.arr ? 'sys.about' : 'arr.status')}</h3>
  <dl class="facts">
    {#each rows as [k, v] (k)}<dt>{k}</dt><dd>{v}</dd>{/each}
  </dl>
{/snippet}

{#snippet diskList()}
  {#if hasDisks(instance.type)}
    <h3>{t('sys.disks')}</h3>
    {#if disks.length === 0}
      <p class="dim">{t('sys.noDisks')}</p>
    {:else}
      <table class="list">
        <thead><tr><th>{t('rec.path')}</th><th>{t('sys.free')}</th><th>{t('sys.total')}</th>{#if look.arr}<th class="used"><span class="sr">{t('sys.used')}</span></th>{/if}</tr></thead>
        <tbody>
          {#each disks as d, n (n)}
            <tr>
              <td data-label={t('rec.path')}>{d.path}{d.label ? ` (${d.label})` : ''}</td>
              <td data-label={t('sys.free')}>{sizeText(d.freeSpace)}</td>
              <td data-label={t('sys.total')}>{sizeText(d.totalSpace)}</td>
              {#if look.arr}<td class="used"><progress max={d.totalSpace} value={d.totalSpace - d.freeSpace} aria-label={t('sys.used')}></progress></td>{/if}
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
{/snippet}

<style>
  h3 {
    margin: var(--s4) 0 var(--s2);
  }

  .issues {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .issues li {
    padding: var(--s2) 0;
    border-bottom: 1px solid var(--line2);
    overflow-wrap: anywhere;
  }

  .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s1) var(--s4);
    margin: 0;
  }

  dt {
    color: var(--dim);
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  progress {
    width: 100%;
    accent-color: var(--acc);
  }
</style>
