<script lang="ts">
  import Dialog from './Dialog.svelte';
  import Notice from './Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { minPassword, newPasswordProblem } from '../lib/auth.ts';

  let { open = $bindable(false) }: { open?: boolean } = $props();
  let current = $state('');
  let password = $state('');
  let repeat = $state('');
  let error = $state('');
  let done = $state(false);
  let busy = $state(false);

  $effect(() => {
    if (open) {
      current = password = repeat = error = '';
      done = false;
    }
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = newPasswordProblem(password, repeat);
    if (error) return;
    busy = true;
    try {
      await request('POST', '/api/auth/password', { current, new: password });
      done = true;
    } catch (err) {
      error = messageOf(err);
    } finally {
      busy = false;
    }
  }
</script>

<Dialog bind:open {busy} title="Change password">
  {#if done}
    <Notice kind="info">Password changed. All other sessions are logged out.</Notice>
    <div class="actions"><button class="btn primary" onclick={() => (open = false)}>Close</button></div>
  {:else}
    <form onsubmit={submit} novalidate>
      <label class="field"><span>Current password</span><input class="input" type="password" bind:value={current} autocomplete="current-password" /></label>
      <label class="field"><span>New password (at least {minPassword} characters)</span><input class="input" type="password" bind:value={password} autocomplete="new-password" /></label>
      <label class="field"><span>Repeat new password</span><input class="input" type="password" bind:value={repeat} autocomplete="new-password" /></label>
      {#if error}<Notice>{error}</Notice>{/if}
      <div class="actions">
        <button type="button" class="btn" disabled={busy} onclick={() => (open = false)}>Cancel</button>
        <button class="btn primary" disabled={busy || !current}>Change password</button>
      </div>
    </form>
  {/if}
</Dialog>
