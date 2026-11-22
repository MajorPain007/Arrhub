<script lang="ts">
  import Notice from './Notice.svelte';
  import Skeleton from './Skeleton.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import type { Instance } from '../lib/instances.ts';
  import { poll } from '../lib/poll.ts';
  import { toast } from '../lib/toast.svelte.ts';
  import { apiBase, commandCall, commandState, durationText, intervalText, whenText } from '../lib/system.ts';

  type Task = { id: number; name: string; taskName: string; interval: number; lastExecution: string; nextExecution: string; lastDuration: string };
  type Command = { id: number; name: string; commandName: string; status: string; result?: string; queued: string; duration?: string; message?: string };

  let { instance }: { instance: Instance } = $props();
  let base = $derived(apiBase(instance.id, instance.type));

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

  async function run(t: Task) {
    try {
      const c = commandCall(base, t.taskName);
      const started = await request<Command>(c.method, c.path, c.body);
      running[started.id] = t.name;
      await loadCommands();
    } catch (e) {
      toast(`${t.name} could not be started: ${messageOf(e)}`);
    }
  }

  loadTasks();
  $effect(() => poll(loadCommands, 3000));
</script>

<div class="bar"><h2>Tasks</h2></div>

{#if error}
  <Notice>The tasks could not be loaded: {error}</Notice>
{:else if !tasks}
  <Skeleton rows={4} label="Loading the tasks…" />
{:else}
  <table class="list">
    <thead><tr><th>Task</th><th>Schedule</th><th>Last run</th><th>Last duration</th><th>Next run</th><th class="end"><span class="sr">Actions</span></th></tr></thead>
    <tbody>
      {#each tasks as t (t.id)}
        <tr>
          <td data-label="Task">{t.name}</td>
          <td data-label="Schedule">{intervalText(t.interval)}</td>
          <td data-label="Last run">{whenText(t.lastExecution)}</td>
          <td data-label="Last duration">{durationText(t.lastDuration)}</td>
          <td data-label="Next run">{whenText(t.nextExecution)}</td>
          <td class="end"><button class="btn small" onclick={() => run(t)}>Run now</button></td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<div class="bar"><h2>Queue</h2></div>
{#if commands.length === 0}
  <p class="dim">No commands yet.</p>
{:else}
  <table class="list">
    <thead><tr><th>Command</th><th>Queued</th><th>Duration</th><th>State</th></tr></thead>
    <tbody>
      {#each commands as c (c.id)}
        {@const s = commandState(c)}
        <tr>
          <td data-label="Command">{c.commandName || c.name}{#if c.message}<br /><small class="dim">{c.message}</small>{/if}</td>
          <td data-label="Queued">{whenText(c.queued)}</td>
          <td data-label="Duration">{durationText(c.duration)}</td>
          <td data-label="State"><span class="badge" class:ok={s.tone === 'ok'} class:err={s.tone === 'err'}>{s.label}</span></td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<style>
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
