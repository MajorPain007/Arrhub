<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { sabCategories } from '../lib/activity.ts';
  import { dayNames, daysText, listOf, newSchedule, sabRun, scheduleActions, scheduleLine, scheduleOf, scheduleProblem, schedulesCall, sectionCall, unwrapConfig, type ScheduleDraft } from '../lib/sab.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { instance }: { instance: string } = $props();
  let lines = $state<string[] | null>(null);
  let servers = $state<{ name: string; label: string }[]>([]);
  let categories = $state<string[]>([]);
  let error = $state('');
  let open = $state(false);
  let draft = $state<ScheduleDraft>(newSchedule());
  let message = $state('');
  let busy = $state(false);
  let removing = $state('');
  let removeOpen = $state(false);
  let actions = $derived(scheduleActions());
  let action = $derived(actions.find((a) => a.value === draft.action));

  async function load() {
    try {
      const misc = unwrapConfig(await sabRun(sectionCall(instance, 'misc'))).misc?.schedlines;
      lines = Array.isArray(misc) ? misc.map(String) : [];
      servers = listOf(await sabRun(sectionCall(instance, 'servers')), 'servers').map((s) => ({ name: String(s.name), label: String(s.displayname || s.name) }));
      categories = (await request<{ categories?: string[] }>('GET', sabCategories(instance).path)).categories ?? [];
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  load();

  const textOf = (d: ScheduleDraft) => {
    const a = actions.find((x) => x.value === d.action);
    const arg = a?.argument === 'server' ? servers.find((s) => s.name === d.arguments)?.label ?? d.arguments : d.arguments;
    return `${a?.label ?? d.action}${arg ? ` ${arg}` : ''}`;
  };

  async function write(next: string[], done: string) {
    await sabRun(schedulesCall(instance, next));
    open = false;
    toast(done);
    await load();
  }

  async function guarded(next: string[], done: string) {
    busy = true;
    message = '';
    try {
      await write(next, done);
    } catch (e) {
      message = messageOf(e);
    } finally {
      busy = false;
    }
  }

  const problem = $derived(scheduleProblem(draft));

  function toggleDay(d: number, on: boolean) {
    const set = new Set([...draft.days]);
    if (on) set.add(String(d));
    else set.delete(String(d));
    draft.days = [...set].sort().join('');
  }

  const toggle = (i: number) => guarded(lines!.map((l, n) => (n === i ? scheduleLine({ ...scheduleOf(l), enabled: !scheduleOf(l).enabled }) : l)), t('sab.sched.changed'));
</script>

<section class="rows">
<div class="bar">
  <h2>{t('section.scheduling')}</h2>
  <button class="btn primary" onclick={() => ((draft = newSchedule()), (message = ''), (open = true))}>{t('sab.sched.add')}</button>
</div>

{#if message && !open}<Notice>{message}</Notice>{/if}

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('section.scheduling'), error })}</Notice>
{:else if !lines}
  <Skeleton rows={3} label={t('arr.loading', { name: t('section.scheduling') })} />
{:else if lines.length === 0}
  <p class="dim">{t('sab.sched.none')}</p>
{:else}
  <table class="list">
    <thead><tr><th>{t('log.time')}</th><th>{t('sab.sched.days')}</th><th>{t('sab.sched.actionCol')}</th><th>{t('arr.enabled')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
    <tbody>
      {#each lines as l, i (i)}
        {@const d = scheduleOf(l)}
        <tr>
          <td data-label={t('log.time')}>{d.hour.padStart(2, '0')}:{d.minute.padStart(2, '0')}</td>
          <td data-label={t('sab.sched.days')}>{daysText(d.days)}</td>
          <td data-label={t('sab.sched.actionCol')}>{textOf(d)}</td>
          <td data-label={t('arr.enabled')}><button class="btn small" disabled={busy} aria-label={t(d.enabled ? 'sab.sched.disableAt' : 'sab.sched.enableAt', { time: `${d.hour.padStart(2, '0')}:${d.minute.padStart(2, '0')}` })} onclick={() => toggle(i)}>{t(d.enabled ? 'sab.newRel.1' : 'sab.newRel.0')}</button></td>
          <td class="end"><button class="btn small danger" onclick={() => ((removing = l), (removeOpen = true))}>{t('common.delete')}</button></td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}
</section>

<Dialog bind:open title={t('sab.sched.add')} {busy}>
  <form onsubmit={(e) => (e.preventDefault(), problem || guarded([...(lines ?? []), scheduleLine($state.snapshot(draft))], t('sab.sched.added')))} novalidate>
    <div class="field"><label class="check"><input type="checkbox" bind:checked={draft.enabled} /> {t('arr.enabled')}</label></div>
    <div class="when">
      <div class="field"><label for="sch-hour">{t('sab.sched.hour')}</label><input id="sch-hour" class="input" type="number" min="0" max="23" bind:value={draft.hour} /></div>
      <div class="field"><label for="sch-minute">{t('sab.sched.minute')}</label><input id="sch-minute" class="input" type="number" min="0" max="59" bind:value={draft.minute} /></div>
    </div>
    <div class="field">
      <span>{t('sab.sched.days')}</span>
      <div class="days" role="group" aria-label={t('sab.sched.days')}>
        {#each dayNames() as n, i (n)}<label class="check"><input type="checkbox" checked={draft.days.includes(String(i + 1))} onchange={(e) => toggleDay(i + 1, e.currentTarget.checked)} /> {n}</label>{/each}
      </div>
    </div>
    <div class="field">
      <label for="sch-action">{t('sab.sched.actionCol')}</label>
      <select id="sch-action" class="input" bind:value={draft.action} onchange={() => (draft.arguments = '')}>
        {#each actions as a (a.value)}<option value={a.value}>{a.label}</option>{/each}
      </select>
    </div>
    {#if action?.argument === 'speed'}
      <div class="field"><label for="sch-arg">{t('sab.sched.speed')}</label><input id="sch-arg" class="input" bind:value={draft.arguments} placeholder={t('sab.sched.speedHint')} /></div>
    {:else if action?.argument === 'category'}
      <div class="field">
        <label for="sch-arg">{t('act.col.category')}</label>
        <select id="sch-arg" class="input" bind:value={draft.arguments}><option value="">{t('sab.choose')}</option>{#each categories as c (c)}<option value={c}>{c}</option>{/each}</select>
      </div>
    {:else if action?.argument === 'server'}
      <div class="field">
        <label for="sch-arg">{t('sab.g.server')}</label>
        <select id="sch-arg" class="input" bind:value={draft.arguments}><option value="">{t('sab.choose')}</option>{#each servers as s (s.name)}<option value={s.name}>{s.label}</option>{/each}</select>
      </div>
    {/if}
    {#if problem}<small class="dim">{problem}</small>{/if}
    {#if message}<Notice>{message}</Notice>{/if}
    <div class="actions">
      <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>{t('common.cancel')}</button>
      <button class="btn primary" disabled={busy || !!problem}>{t('arr.add')}</button>
    </div>
  </form>
</Dialog>

<ConfirmDialog bind:open={removeOpen} title={t('sab.sched.deleteTitle')} label={t('common.delete')} danger onconfirm={() => write((lines ?? []).filter((l, i, all) => l !== removing || all.indexOf(l) !== i), t('sab.sched.deleted'))}>
  <p>{t('sab.sched.deleteText', { action: textOf(scheduleOf(removing)), time: `${scheduleOf(removing).hour.padStart(2, '0')}:${scheduleOf(removing).minute.padStart(2, '0')}` })}</p>
</ConfirmDialog>

<style>
  .when {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--s3);
  }

  .days {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--s3);
  }
</style>
