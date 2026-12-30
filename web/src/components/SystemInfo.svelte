<script lang="ts">
  import AppLink from './AppLink.svelte';
  import Notice from './Notice.svelte';
  import Icon from './Icon.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Health } from '../lib/health.ts';
  import type { Instance } from '../lib/instances.ts';
  import { sizeText } from '../lib/format.ts';
  import { apiBase, appLinks, hasDisks, healthPlace, uptimeText } from '../lib/system.ts';
  import { t } from '../lib/i18n.ts';
  import { linkParts, safeLink } from '../lib/url.ts';
  import { poll } from '../lib/poll.ts';
  import { hrefFor } from '../lib/router.ts';
  import { sectionsFor } from '../lib/settings.ts';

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

  let clock = $state(Date.now());
  $effect(() => poll(async () => void (clock = Date.now()), 1000));

  let hint = $derived(linkParts(t('sys.healthHint')));

  function placeOf(source = '') {
    const sub = healthPlace(source);
    if (sub === 'updates') return { href: hrefFor({ page: 'app', id: instance.id, area: 'system', sub }), label: t('section.updates'), icon: 'updates' as const };
    if (sectionsFor(instance.type).some((s) => s.key === sub)) return { href: hrefFor({ page: 'app', id: instance.id, area: 'settings', sub }), label: t('menu.settings'), icon: 'settings' as const };
  }

  const share = (d: { freeSpace: number; totalSpace: number }) => Math.round(100 - (d.freeSpace / d.totalSpace) * 100);

  let packageBy = $derived(/^\[([^\]]+)\]\((https?:[^)]+)\)$/.exec(String(status?.packageAuthor ?? '')));

  let rows = $derived(
    status
      ? [
          [t('sys.version'), status.version],
          [t('sys.package'), status.packageVersion],
          [t('sys.runtime'), status.runtimeVersion && `${t('arr.yes')} (${status.runtimeVersion})`],
          [t('sys.docker'), status.isDocker && t('arr.yes')],
          [t('sys.database'), `${status.databaseType ?? ''} ${status.databaseVersion ?? ''}`.trim().replace(/^./, (c) => c.toUpperCase())],
          [t('sys.migration'), status.migrationVersion],
          [t('sys.appData'), status.appData],
          [t('sys.startup'), status.startupPath],
          [t('sys.mode'), String(status.mode ?? '').replace(/^./, (c) => c.toUpperCase())],
          [t('sys.uptime'), uptimeText(status.startTime as string, clock)],
        ].filter((r) => r[1])
      : [],
  );
</script>


{#if error}
  <Notice>{t('sys.infoFailed', { error })}</Notice>
{:else if !status}
  <Skeleton rows={5} label={t('sys.loading')} />
{:else}
  <h3>{t('sys.health')}</h3>
  {#if health.length === 0}
    <p>{t('sys.noIssues')}</p>
  {:else}
    <table class="list">
      <thead><tr><th class="kind"><span class="sr">{t('arr.type')}</span></th><th>{t('act.col.message')}</th><th class="acts">{t('arr.actions')}</th></tr></thead>
      <tbody>
        {#each health as h, i (i)}
          {@const place = placeOf(h.source)}
          {@const wiki = safeLink(h.wikiUrl ?? '')}
          <tr>
            <td class="kind {h.type.toLowerCase()}" title={h.type}><Icon name="error" /><span class="sr">{h.type}</span></td>
            <td data-label={t('act.col.message')}>{h.message}</td>
            <td class="acts">
              {#if wiki}<a href={wiki} target="_blank" rel="noopener noreferrer" title={t('sys.readWiki')} aria-label={t('sys.readWiki')}><Icon name="book" size={12} /></a>{/if}
              {#if place}<a href={place.href} title={place.label} aria-label={place.label}><Icon name={place.icon} size={12} /></a>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    <Notice kind="info">{hint[0]}<a href={hrefFor({ page: 'app', id: instance.id, area: 'system', sub: 'logs' })}>{hint[1]}</a>{hint[2]}</Notice>
  {/if}

  {@render diskList()}
  {@render about()}
  <h3>{t('sys.moreInfo')}</h3>
  <dl class="facts">
    {#each appLinks(instance.type) as [k, url] (k)}<dt>{t(`sys.link.${k}`)}</dt><dd><AppLink href={url} text={url.replace(/^https:\/\/(www\.)?/, '')} /></dd>{/each}
  </dl>

{/if}

{#snippet about()}
  <h3>{t('sys.about')}</h3>
  <dl class="facts">
    {#each rows as [k, v] (k)}<dt>{k}</dt><dd>{v}{#if packageBy && k === t('sys.package')} {' '}{t('sys.by')}{' '}<AppLink href={packageBy[2]} text={packageBy[1]} />{/if}</dd>{/each}
  </dl>
{/snippet}

{#snippet diskList()}
  {#if hasDisks(instance.type)}
    <h3>{t('sys.disks')}</h3>
    {#if disks.length === 0}
      <p class="dim">{t('sys.noDisks')}</p>
    {:else}
      <table class="list disks">
        <thead><tr><th>{t('sys.location')}</th><th>{t('sys.free')}</th><th>{t('sys.total')}</th><th class="used"><span class="sr">{t('sys.used')}</span></th></tr></thead>
        <tbody>
          {#each disks as d, n (n)}
            <tr>
              <td data-label={t('rec.path')}>{d.path}{d.label ? ` (${d.label})` : ''}</td>
              <td data-label={t('sys.free')}>{sizeText(d.freeSpace)}</td>
              <td data-label={t('sys.total')}>{sizeText(d.totalSpace)}</td>
              <td class="used"><div class="meter" role="meter" aria-label={t('sys.used')} aria-valuemin="0" aria-valuemax="100" aria-valuenow={share(d)} title="{share(d)}%" class:warn={share(d) > 80} class:err={share(d) > 90}><i style:width="{share(d)}%"></i></div></td>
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

  .kind {
    width: 30px;
  }

  .kind.warning {
    color: var(--warn);
  }

  .kind.error {
    color: var(--err);
  }

  .acts {
    width: 66px;
    text-align: center;
  }

  .acts a {
    display: block;
    line-height: 1;
    padding: 4px;
  }

  .facts {
    display: grid;
    grid-template-columns: 160px 1fr;
    gap: 0 20px;
    margin: 0;
  }

  dt {
    font-weight: 700;
    text-align: right;
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .disks th:nth-child(n + 2) {
    width: 150px;
  }

  .meter {
    height: 15px;
    overflow: hidden;
    border-radius: 4px;
    background: var(--meter);
  }

  .meter i {
    display: block;
    height: 100%;
    background: var(--acc);
  }

  .meter.warn i {
    background: var(--warn);
  }

  .meter.err i {
    background: var(--err);
  }
</style>
