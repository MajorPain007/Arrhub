<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { dateText, sizeText } from '../lib/format.ts';
  import { clearServerCounters, dailySeries, deleteCall, lastDays, listOf, retypeHint, statsCall, sabRun, sectionCall, serverCall, serverDraftOf, serverTestCall, serverVerify, testResult, type ServerDraft } from '../lib/sab.ts';
  import { toast } from '../lib/toast.svelte.ts';

  type Server = Record<string, unknown>;

  let { instance }: { instance: string } = $props();
  let servers = $state<Server[] | null>(null);
  let error = $state('');
  let open = $state(false);
  let name = $state('');
  let draft = $state<ServerDraft>(serverDraftOf());
  let hasPassword = $state(false);
  let message = $state('');
  let retype = $state('');
  let tested = $state<{ ok: boolean; message: string } | null>(null);
  let busy = $state(false);
  let removing = $state<Server | null>(null);
  let removeOpen = $state(false);
  let stats = $state<Record<string, { day: number; total: number; daily?: Record<string, number> }>>({});
  let range = $state(lastDays(new Date()));
  let charts = $derived((servers ?? []).map((s) => ({ name: String(s.displayname || s.name), days: dailySeries(stats[String(s.name)]?.daily, range.start, range.end) })));
  let peak = $derived(Math.max(1, ...charts.flatMap((c) => c.days.map((d) => d.bytes))));
  let clearing = $state<Server | null>(null);
  let clearOpen = $state(false);

  async function load() {
    try {
      servers = listOf(await sabRun(sectionCall(instance, 'servers')), 'servers');
      error = '';
      stats = (await request<{ servers?: typeof stats }>('GET', statsCall(instance).path)).servers ?? {};
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  function edit(s?: Server) {
    name = s ? String(s.name) : '';
    draft = serverDraftOf(s);
    hasPassword = !!s?.password;
    message = '';
    retype = '';
    tested = null;
    open = true;
  }

  async function save() {
    busy = true;
    message = '';
    retype = '';
    try {
      await sabRun(serverCall(instance, $state.snapshot(draft), name));
      open = false;
      toast(t('arr.saved', { name: String(draft.displayname || name) }));
      await load();
    } catch (e) {
      retype = retypeHint(e);
      message = retype ? '' : messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function test() {
    busy = true;
    tested = null;
    retype = '';
    try {
      const a = await sabRun<{ value?: unknown }>(serverTestCall(instance, $state.snapshot(draft), name));
      tested = testResult(a.value);
    } catch (e) {
      retype = retypeHint(e);
      tested = retype ? null : { ok: false, message: messageOf(e) };
    } finally {
      busy = false;
    }
  }

  async function clearCounters() {
    await clearServerCounters(instance, String(clearing!.name));
    toast(t('sab.srv.countersReset', { name: String(clearing!.displayname || clearing!.name) }));
    await load();
  }

  async function remove() {
    await sabRun(deleteCall(instance, 'servers', String(removing!.name)));
    toast(t('arr.deleted', { name: String(removing!.displayname || removing!.name) }));
    await load();
  }
</script>

<section class="rows">
<div class="bar">
  <h2>{t('section.servers')}</h2>
  <button class="btn primary" onclick={() => edit()}>{t('sab.srv.add')}</button>
</div>

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('section.servers'), error })}</Notice>
{:else if !servers}
  <Skeleton rows={3} label={t('arr.loading', { name: t('section.servers') })} />
{:else if servers.length === 0}
  <p class="dim">{t('sab.srv.none')}</p>
{:else}
  <table class="list">
    <thead><tr><th>{t('sab.g.server')}</th><th>{t('sab.srv.address')}</th><th>{t('sab.srv.connections')}</th><th>{t('sab.status.downloaded')}</th><th>{t('arr.status')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
    <tbody>
      {#each servers as s (s.name)}
        <tr>
          <td data-label={t('sab.g.server')}>{s.displayname || s.name}</td>
          <td data-label={t('sab.srv.address')}>{s.host}:{s.port}{s.ssl ? ' (SSL)' : ''}</td>
          <td data-label={t('sab.srv.connections')}>{s.connections}</td>
          <td data-label={t('sab.status.downloaded')}>{t('sab.srv.amount', { today: sizeText(stats[String(s.name)]?.day ?? 0), total: sizeText(stats[String(s.name)]?.total ?? 0) })}</td>
          <td data-label={t('arr.status')}><span class="badge" class:err={!s.enable}>{t(s.enable ? 'arr.enabled' : 'arr.disabled')}</span></td>
          <td class="end">
            <button class="btn small" aria-label={t('sab.editOf', { name: String(s.displayname || s.name) })} onclick={() => edit(s)}>{t('common.edit')}</button>
            <button class="btn small" onclick={() => ((clearing = s), (clearOpen = true))}>{t('sab.srv.resetCounters')}</button>
            <button class="btn small danger" aria-label={t('sab.deleteOf', { name: String(s.displayname || s.name) })} onclick={() => ((removing = s), (removeOpen = true))}>{t('common.delete')}</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}
</section>

{#if servers?.length}
  <div class="bar">
    <h3>{t('sab.srv.daily')}</h3>
    <label class="field"><span>{t('sab.srv.from')}</span><input class="input" type="date" bind:value={range.start} /></label>
    <label class="field"><span>{t('sab.srv.to')}</span><input class="input" type="date" bind:value={range.end} /></label>
  </div>
  {#each charts as c (c.name)}
    <figure class="chart">
      <figcaption>{c.name} <span class="dim">· {t('sab.srv.sum', { total: sizeText(c.days.reduce((n, d) => n + d.bytes, 0)), most: sizeText(Math.max(0, ...c.days.map((d) => d.bytes))) })}</span></figcaption>
      <svg viewBox="0 0 {Math.max(1, c.days.length) * 10} 60" preserveAspectRatio="none" role="img" aria-label={t('sab.srv.chart', { name: c.name, from: dateText(`${range.start}T00:00:00`), to: dateText(`${range.end}T00:00:00`) })}>
        <line class="base" x1="0" y1="60" x2={c.days.length * 10} y2="60" />
        {#each c.days as d, i (d.date)}
          <g>
            <title>{dateText(`${d.date}T00:00:00`)}: {sizeText(d.bytes)}</title>
            <rect class="hit" x={i * 10} y="0" width="10" height="60" />
            {#if d.bytes > 0}<rect class="day" x={i * 10 + 1} y={60 - Math.max(1, (d.bytes / peak) * 60)} width="8" height={Math.max(1, (d.bytes / peak) * 60)} rx="1" />{/if}
          </g>
        {/each}
      </svg>
    </figure>
  {/each}
{/if}

<Dialog bind:open title={name ? t('arr.editName', { title: String(draft.displayname || name) }) : t('sab.srv.add')} {busy}>
  <form onsubmit={(e) => (e.preventDefault(), save())} novalidate>
    <div class="field"><label for="srv-displayname">{t('sab.srv.name')}</label><input id="srv-displayname" class="input" bind:value={draft.displayname as string} autocomplete="off" /></div>
    <div class="field"><label for="srv-host">{t('sab.srv.host')}</label><input id="srv-host" class="input" bind:value={draft.host as string} autocomplete="off" autocapitalize="none" spellcheck="false" /></div>
    <div class="field"><label for="srv-port">{t('sab.srv.port')}</label><input id="srv-port" class="input" type="number" bind:value={draft.port as string} /></div>
    <div class="field"><label for="srv-username">{t('sab.srv.username')}</label><input id="srv-username" class="input" bind:value={draft.username as string} autocomplete="off" autocapitalize="none" /></div>
    <div class="field">
      <label for="srv-password">{t('sab.srv.password')}</label>
      <input id="srv-password" class="input" type="password" autocomplete="new-password" placeholder={hasPassword ? t('sab.srv.keep') : ''} aria-invalid={retype ? 'true' : undefined} aria-describedby={retype ? 'srv-password-hint' : undefined} bind:value={draft.password as string} />
      {#if retype}<small id="srv-password-hint" class="error">{retype}</small>{/if}
    </div>
    <div class="field"><label for="srv-connections">{t('sab.srv.connections')}</label><input id="srv-connections" class="input" type="number" bind:value={draft.connections as string} /></div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.ssl as boolean} /> SSL</label></div>
    <div class="field">
      <label for="srv-verify">{t('sab.srv.verify')}</label>
      <select id="srv-verify" class="input" bind:value={draft.ssl_verify}>
        {#each serverVerify() as o (o.value)}<option value={o.value}>{o.name}</option>{/each}
      </select>
    </div>
    <div class="field"><label for="srv-timeout">{t('sab.srv.timeout')}</label><input id="srv-timeout" class="input" type="number" bind:value={draft.timeout as string} /></div>
    <div class="field"><label for="srv-retention">{t('sab.srv.retention')}</label><input id="srv-retention" class="input" type="number" bind:value={draft.retention as string} /></div>
    <div class="field"><label for="srv-priority">{t('prov.priority')}</label><input id="srv-priority" class="input" type="number" bind:value={draft.priority as string} /><small class="dim">{t('sab.srv.priorityHint')}</small></div>
    <div class="field"><label for="srv-pipelining">{t('sab.srv.pipelining')}</label><input id="srv-pipelining" class="input" type="number" bind:value={draft.pipelining_requests as string} /></div>
    <div class="field"><label for="srv-quota">{t('sab.g.quota')}</label><input id="srv-quota" class="input" bind:value={draft.quota as string} placeholder={t('sab.srv.quotaHint')} /></div>
    <div class="field"><label for="srv-ciphers">{t('sab.srv.ciphers')}</label><input id="srv-ciphers" class="input" bind:value={draft.ssl_ciphers as string} autocapitalize="none" spellcheck="false" /></div>
    <div class="field"><label for="srv-expire">{t('sab.srv.expire')}</label><input id="srv-expire" class="input" type="date" bind:value={draft.expire_date as string} /><small class="dim">{t('sab.srv.expireHint')}</small></div>
    <div class="field"><label for="srv-notes">{t('sab.srv.notes')}</label><input id="srv-notes" class="input" bind:value={draft.notes as string} /></div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.enable as boolean} /> {t('sab.srv.enable')}</label></div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.required as boolean} /> {t('sab.srv.required')}</label><small class="dim">{t('sab.srv.requiredHint')}</small></div>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.optional as boolean} /> {t('sab.srv.optional')}</label><small class="dim">{t('sab.srv.optionalHint')}</small></div>
    {#if tested}<Notice kind={tested.ok ? 'ok' : 'error'}>{tested.message}</Notice>{/if}
    {#if message}<Notice>{message}</Notice>{/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={test}>{t('sab.srv.test')}</button>
      <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>{t('common.cancel')}</button>
      <button class="btn primary" disabled={busy || !String(draft.displayname).trim() || !String(draft.host).trim()}>{t('arr.save')}</button>
    </div>
  </form>
</Dialog>

<ConfirmDialog bind:open={removeOpen} title={t('arr.deleteTitle', { title: String(removing?.displayname || removing?.name || '') })} label={t('common.delete')} danger onconfirm={remove}>
  <p>{t('sab.srv.deleteText')}</p>
</ConfirmDialog>

<ConfirmDialog bind:open={clearOpen} title={t('sab.srv.resetTitle', { name: String(clearing?.displayname || clearing?.name || '') })} label={t('sab.srv.resetCounters')} danger onconfirm={clearCounters}>
  <p>{t('sab.srv.resetText')}</p>
</ConfirmDialog>

<style>
  .error {
    color: var(--err);
  }

  .chart {
    margin: 0 0 var(--s4);
  }

  .chart svg {
    display: block;
    width: 100%;
    height: 80px;
  }

  .chart .base {
    stroke: var(--line3);
    vector-effect: non-scaling-stroke;
  }

  .chart .hit {
    fill: transparent;
  }

  .chart .day {
    fill: var(--acc);
  }

  .chart g:hover .hit {
    fill: var(--hover);
  }
</style>
