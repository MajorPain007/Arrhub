<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { request } from '../lib/api.ts';
  import { monitorOptions, seasonPassCall } from '../lib/detail.ts';
  import { toast } from '../lib/toast.svelte.ts';

  let { open = $bindable(false), instance, id, title, onsaved }: { open?: boolean; instance: string; id: number; title: string; onsaved: () => void } = $props();
  let monitor = $state('');

  $effect(() => {
    if (open) monitor = '';
  });

  async function save() {
    if (!monitor) throw new Error('Choose which episodes to monitor');
    const call = seasonPassCall(instance, id, monitor);
    await request(call.method, call.path, call.body);
    toast(`Monitoring of ${title} was saved`);
    onsaved();
  }
</script>

<ConfirmDialog bind:open title="Series monitoring · {title}" label="Save" onconfirm={save}>
  <p>Choose which episodes of {title} are monitored from now on. This changes the monitoring of every season and episode.</p>
  <label class="field">
    <span>Monitor</span>
    <select class="input" bind:value={monitor}>
      <option value="">Choose…</option>
      {#each monitorOptions as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
    </select>
  </label>
</ConfirmDialog>
