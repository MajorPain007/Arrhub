<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { filterRows, sabLogPath, sabRows, type SabRow } from '../lib/logs.ts';
  import { poll } from '../lib/poll.ts';
  import { clearWarningsCall, sabRun } from '../lib/sab.ts';
  import { whenText } from '../lib/system.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { id }: { id: string } = $props();
  let rows = $state<SabRow[] | null>(null);
  let term = $state('');
  let auto = $state(false);
  let error = $state('');
  let busy = $state(false);
  let clearOpen = $state(false);
  let shown = $derived(filterRows((rows ?? []).map((r) => ({ ...r, logger: r.origin })), term));

  async function load() {
    busy = true;
    try {
      rows = sabRows(await request('GET', sabLogPath(id)));
      error = '';
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }

  async function clear() {
    await sabRun(clearWarningsCall(id));
    toast(t('sab.log.cleared'));
    await load();
  }

  $effect(() => {
    if (auto) return poll(load, 5000);
    void load();
  });
</script>

<div class="bar">
  <h2>{t('sab.log.title')}</h2>
  <div class="actions">
    <input class="input" type="search" placeholder={t('sab.search')} aria-label={t('sab.log.search')} bind:value={term} />
    <label class="check"><input type="checkbox" bind:checked={auto} /> {t('log.auto')}</label>
    <button class="btn small" disabled={busy} onclick={load}>{t('log.reload')}</button>
    <button class="btn small danger" disabled={busy || !rows?.length} onclick={() => (clearOpen = true)}>{t('sab.log.clear')}</button>
  </div>
</div>
<p class="dim">{t('sab.log.hint')}</p>

{#if error}<Notice>{t('arr.loadFailed', { name: t('sab.log.title'), error })}</Notice>{/if}

{#if !rows}
  {#if !error}<Skeleton rows={4} label={t('arr.loading', { name: t('sab.log.title') })} />{/if}
{:else if shown.length === 0}
  <p class="dim">{t('log.noEntries')}</p>
{:else}
  <table class="list">
    <thead><tr><th>{t('log.time')}</th><th>{t('log.level')}</th><th>{t('act.col.source')}</th><th>{t('act.col.message')}</th></tr></thead>
    <tbody>
      {#each shown as r, n (n)}
        <tr>
          <td data-label={t('log.time')}>{whenText(r.time)}</td>
          <td data-label={t('log.level')}><span class="badge" class:err={r.level === 'error'}>{r.level}</span></td>
          <td data-label={t('act.col.source')}>{r.origin}</td>
          <td data-label={t('act.col.message')} class="msg">{r.message}</td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<ConfirmDialog bind:open={clearOpen} title={t('sab.log.clearTitle')} label={t('sab.log.clear')} danger onconfirm={clear}>
  <p>{t('sab.log.clearText')}</p>
</ConfirmDialog>

<style>
  .msg {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .check {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }
</style>
