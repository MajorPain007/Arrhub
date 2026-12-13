<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Notice from '../components/Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { has, t } from '../lib/i18n.ts';
  import { typeLabels, type Diag } from '../lib/instances.ts';
  import { hrefFor } from '../lib/router.ts';

  let diag = $state<Diag | null>(null);
  let error = $state('');
  let busy = $state(false);
  let reachable = $derived(diag?.instances.filter((i) => i.reachable).length ?? 0);

  async function load() {
    busy = true;
    error = '';
    try {
      diag = await request<Diag>('GET', '/api/diag');
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }

  function modeText(mode: string) {
    const key = `settings.mode.${mode}`;
    return has(key) ? t(key) : mode;
  }

  load();
</script>

<section>
  <div class="bar">
    <h2>
      {#if diag}{t('diag.reachable', { reachable, count: diag.instances.length })}{:else}{t('title.instances')}{/if}
    </h2>
    <button class="btn" disabled={busy} onclick={load}><Icon name="refresh" size={16} />{busy ? t('health.unknown') : t('diag.again')}</button>
  </div>
  {#if error}<Notice>{t('diag.failed', { error })}</Notice>{/if}
  {#if !diag}
    {#if busy}<Skeleton rows={4} label={t('diag.checking')} />{/if}
  {:else}
    {#each diag.notices as n (n)}<Notice kind="info">{n}</Notice>{/each}
    {#if diag.instances.length === 0}
      <p class="dim">{t('diag.none')}</p>
    {:else}
      <table class="list" class:stale={busy}>
        <thead><tr><th>{t('logs.instance')}</th><th>{t('settings.col.type')}</th><th>{t('diag.status')}</th><th>{t('diag.version')}</th><th>{t('diag.response')}</th><th>{t('diag.error')}</th></tr></thead>
        <tbody>
          {#each diag.instances as i (i.id)}
            <tr>
              <td data-label={t('logs.instance')}><a href={hrefFor({ page: 'app', id: i.id })}>{i.name || i.id}</a></td>
              <td data-label={t('settings.col.type')}>{typeLabels[i.type]}</td>
              <td data-label={t('diag.status')}>{#if i.reachable}<span class="badge ok">{t('diag.ok')}</span>{:else}<span class="badge err">{t('diag.bad')}</span>{/if}</td>
              <td data-label={t('diag.version')}>{i.version || '–'}</td>
              <td data-label={t('diag.response')}>{i.responseMs} ms</td>
              <td data-label={t('diag.error')} class:err={i.error}>
                <div>
                  {i.error || '–'}
                  {#if i.detail}<details><summary>{t('diag.details')}</summary><code>{i.detail}</code></details>{/if}
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
</section>

{#if diag}
  <section>
    <div class="bar"><h2>{t('diag.blocked')}</h2></div>
    {#if diag.locks.length === 0}
      <p class="dim">{t('diag.noneBlocked')}</p>
    {:else}
      <table class="list">
        <thead><tr><th>{t('diag.address')}</th><th>{t('diag.blockedFor')}</th><th>{t('diag.remaining')}</th></tr></thead>
        <tbody>
          {#each diag.locks as l (l.kind + l.ip)}
            <tr>
              <td data-label={t('diag.address')}>{l.ip === 'all' ? t('diag.all') : l.ip}</td>
              <td data-label={t('diag.blockedFor')}>{l.kind === 'login' ? t('settings.login') : t('settings.tokens')}</td>
              <td data-label={t('diag.remaining')}>{l.seconds} s</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </section>

  <section>
    <div class="bar"><h2>arrhub</h2></div>
    <dl>
      <dt>{t('diag.version')}</dt><dd>{diag.version}</dd>
      <dt>{t('diag.loginMode')}</dt><dd>{modeText(diag.loginMode)}</dd>
      <dt>{t('diag.config')}</dt><dd>{diag.configPath}</dd>
      <dt>{t('diag.you')}</dt><dd>{diag.client.address}</dd>
      <dt>{t('diag.peer')}</dt><dd>{diag.client.peer}</dd>
      <dt>{t('diag.proxies')}</dt><dd>{diag.trustedProxies.join(', ') || t('diag.noProxies')}</dd>
    </dl>
  </section>
{/if}

<style>
  section {
    max-width: 1100px;
    margin-bottom: 24px;
  }

  section :global(.notice) {
    margin-bottom: 8px;
  }

  .err {
    color: var(--err);
  }

  details {
    color: var(--dim);
    font-size: 13px;
  }

  summary {
    line-height: var(--tap);
    cursor: pointer;
  }

  code {
    overflow-wrap: anywhere;
  }

  .stale {
    opacity: 0.6;
  }

  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 4px 16px;
    margin: 0;
  }

  dt {
    color: var(--dim);
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>
