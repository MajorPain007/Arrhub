<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Notice from '../components/Notice.svelte';
  import Empty from '../components/Empty.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { clientLogPath, reportText, type Entry } from '../lib/clientlog.ts';
  import { dateTimeText } from '../lib/format.ts';
  import { toast } from '../lib/toast.svelte.ts';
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

  let entries = $state<Entry[] | null>(null);
  let logError = $state('');
  let report = $state('');
  let reportField = $state<HTMLTextAreaElement>();
  let clearing = $state(false);

  async function loadLog() {
    try {
      entries = (await request<{ entries: Entry[] }>('GET', clientLogPath)).entries;
      logError = '';
    } catch (e) {
      logError = messageOf(e);
    }
  }

  async function copyReport() {
    const text = reportText(entries ?? []);
    try {
      await navigator.clipboard.writeText(text);
      report = '';
      toast(t('diag.reportCopied'));
    } catch {
      report = text;
      requestAnimationFrame(() => reportField?.select());
    }
  }

  async function clearLog() {
    await request('DELETE', clientLogPath);
    report = '';
    await loadLog();
  }

  function modeText(mode: string) {
    const key = `settings.mode.${mode}`;
    return has(key) ? t(key) : mode;
  }

  load();
  loadLog();
</script>

<section>
  <div class="bar">
    <h2>
      {#if diag}{t('diag.reachable', { reachable, count: diag.instances.length })}{:else}{t('settings.instances')}{/if}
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

<section>
  <div class="bar">
    <h2>{t('diag.clientLog')}</h2>
    {#if entries?.length}
      <div class="tools">
        <button class="btn" onclick={copyReport}>{t('diag.copyReport')}</button>
        <button class="btn danger" onclick={() => (clearing = true)}><Icon name="trash" size={16} />{t('diag.clearLog')}</button>
      </div>
    {/if}
  </div>
  <p class="dim">{t('diag.clientLogHint')}</p>
  {#if logError}<Notice>{t('diag.clientLogFailed', { error: logError })}</Notice>{/if}
  {#if report}
    <Notice>{t('diag.copyBlocked')}</Notice>
    <textarea class="input report" bind:this={reportField} readonly rows="8" aria-label={t('diag.copyReport')} value={report}></textarea>
  {/if}
  {#if entries?.length === 0}
    <Empty icon="check" text={t('diag.clientLogEmpty')} />
  {:else if entries}
    <table class="list">
      <thead><tr><th>{t('diag.when')}</th><th>{t('diag.count')}</th><th>{t('diag.kind')}</th><th>{t('diag.page')}</th><th>{t('diag.version')}</th><th>{t('diag.message')}</th></tr></thead>
      <tbody>
        {#each entries as e, i (i)}
          <tr>
            <td data-label={t('diag.when')}>{dateTimeText(e.last)}</td>
            <td data-label={t('diag.count')}>{e.count}×</td>
            <td data-label={t('diag.kind')}>{t(`diag.kind.${e.kind}`)}</td>
            <td data-label={t('diag.page')}><code>{e.page || '–'}</code></td>
            <td data-label={t('diag.version')}>{e.version}</td>
            <td data-label={t('diag.message')} class="err">
              <div>
                {e.message}
                <details>
                  <summary>{t('diag.details')}</summary>
                  <dl>
                    <dt>{t('diag.first')}</dt><dd>{dateTimeText(e.first)}</dd>
                    <dt>{t('diag.browser')}</dt><dd>{e.browser || '–'}</dd>
                  </dl>
                  {#if e.stack}<pre>{e.stack}</pre>{/if}
                </details>
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</section>

<ConfirmDialog bind:open={clearing} title={t('diag.clearLogTitle')} label={t('diag.clearLog')} danger onconfirm={clearLog}>
  <p>{t('diag.clearLogText', { count: entries?.length ?? 0 })}</p>
</ConfirmDialog>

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

  .tools {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .report {
    width: 100%;
    margin-bottom: 8px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
  }

  pre {
    max-height: 240px;
    margin: 4px 0 0;
    overflow: auto;
    font-size: 12px;
    white-space: pre-wrap;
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
