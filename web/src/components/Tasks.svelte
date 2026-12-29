<script lang="ts">
  import Icon from './Icon.svelte';
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { poll } from '../lib/poll.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { t } from '../lib/i18n.ts';
  import { apiBase, commandCall, commandState, durationText, intervalText, whenText, type Tone } from '../lib/system.ts';
  import { sinceText } from '../lib/format.ts';

  type Task = { id: number; name: string; taskName: string; interval: number; lastExecution: string; nextExecution: string; lastDuration: string };
  type Command = { id: number; name: string; commandName: string; status: string; result?: string; queued: string; started?: string; ended?: string; trigger?: string; duration?: string; message?: string };

  let { instance }: { instance: Instance } = $props();
  let base = $derived(apiBase(instance.id, instance.type));

  const stateIcon: Record<Tone, 'check' | 'close' | 'refresh' | 'pause'> = { ok: 'check', err: 'close', busy: 'refresh', dim: 'pause' };
  const nextText = (at: string) => (Date.parse(at) > Date.now() ? sinceText(at) : t('tasks.now'));

  let tasks = $state<Task[] | null>(null);
  let commands = $state<Command[]>([]);
  let error = $state('');
  let running = $state<Record<number, string>>({});

  async function loadTasks() {
    try {
      tasks = await request<Task[]>('GET', `${base}/system/task`);
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  async function loadCommands() {
    commands = (await request<Command[]>('GET', `${base}/command`)).sort((a, b) => b.id - a.id).slice(0, 20);
    let finished = false;
    for (const c of commands) {
      if (running[c.id] && commandState(c).tone !== 'busy') {
        const s = commandState(c);
        toast(`${running[c.id]}: ${s.label}`);
        delete running[c.id];
        finished = true;
      }
    }
    if (finished) await loadTasks();
  }

  async function run(task: Task) {
    try {
      const c = commandCall(base, task.taskName);
      const started = await request<Command>(c.method, c.path, c.body);
      running[started.id] = task.name;
      await loadCommands();
    } catch (e) {
      toast(t('tasks.startFailed', { name: task.name, error: messageOf(e) }));
    }
  }

  loadTasks();
  $effect(() => poll(loadCommands, 3000));
</script>

<div class="bar"><h2>{t('tasks.scheduled')}</h2></div>

{#if error}
  <Notice>{t('arr.loadFailed', { name: t('section.tasks'), error })}</Notice>
{:else if !tasks}
  <Skeleton rows={4} label={t('arr.loading', { name: t('section.tasks') })} />
{:else}
  <table class="list">
    <thead><tr><th>{t('tasks.task')}</th><th>{t('tasks.interval')}</th><th>{t('tasks.last')}</th><th>{t('tasks.lastDuration')}</th><th>{t('tasks.next')}</th><th class="end"><span class="sr">{t('arr.actions')}</span></th></tr></thead>
    <tbody>
      {#each tasks as task (task.id)}
        <tr>
          <td data-label={t('tasks.task')}>{task.name}</td>
          <td data-label={t('tasks.interval')}>{intervalText(task.interval)}</td>
          <td data-label={t('tasks.last')} title={whenText(task.lastExecution)}>{task.interval ? sinceText(task.lastExecution) : '-'}</td>
          <td data-label={t('tasks.lastDuration')}>{durationText(task.lastDuration)}</td>
          <td data-label={t('tasks.next')} title={whenText(task.nextExecution)}>{task.interval ? nextText(task.nextExecution) : '-'}</td>
          <td class="end"><button class="btn ghost row" title={t('tasks.run')} aria-label="{t('tasks.run')} {task.name}" onclick={() => run(task)}><Icon name="refresh" size={12} /></button></td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<div class="bar"><h2>{t('tasks.queue')}</h2></div>
{#if commands.length === 0}
  <p class="dim">{t('tasks.noCommands')}</p>
{:else}
  <table class="list">
    <thead><tr><th class="icons"><span class="sr">{t('arr.status')}</span></th><th>{t('tasks.command')}</th><th>{t('tasks.queued')}</th><th>{t('tasks.started')}</th><th>{t('tasks.ended')}</th><th>{t('tasks.duration')}</th></tr></thead>
    <tbody>
      {#each commands as c (c.id)}
        {@const s = commandState(c)}
        <tr>
          <td class="icons" data-label={t('arr.status')}><Icon name={c.trigger === 'manual' ? 'user' : c.trigger === 'scheduled' ? 'clock' : 'rocket'} /> <span class={s.tone} title={s.label}><Icon name={stateIcon[s.tone]} /></span><span class="sr">{s.label}</span></td>
          <td data-label={t('tasks.command')}>{c.commandName || c.name}{#if c.message}<br /><small class="dim">{c.message}</small>{/if}</td>
          <td data-label={t('tasks.queued')} title={whenText(c.queued)}>{sinceText(c.queued)}</td>
          <td data-label={t('tasks.started')} title={whenText(c.started)}>{sinceText(c.started ?? '')}</td>
          <td data-label={t('tasks.ended')} title={whenText(c.ended)}>{sinceText(c.ended ?? '')}</td>
          <td data-label={t('tasks.duration')}>{c.duration ? durationText(c.duration) : ''}</td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<style>
  .icons {
    width: 50px;
    white-space: nowrap;
  }

  .ok {
    color: var(--ok);
  }

  .err {
    color: var(--err);
  }

</style>
