<script lang="ts">
  import AuthCard from '../components/AuthCard.svelte';
  import Notice from '../components/Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { minPassword, newPasswordProblem } from '../lib/auth.ts';

  let { ondone }: { ondone: () => void } = $props();
  let username = $state('admin');
  let password = $state('');
  let repeat = $state('');
  let error = $state('');
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = newPasswordProblem(password, repeat);
    if (error) return;
    busy = true;
    try {
      await request('POST', '/api/auth/setup', { username, password });
      ondone();
    } catch (err) {
      error = messageOf(err);
    } finally {
      busy = false;
    }
  }
</script>

<AuthCard title="Create the login for arrhub">
  <form onsubmit={submit} novalidate>
    <label class="field"><span>Username</span><input class="input" bind:value={username} autocomplete="username" required /></label>
    <label class="field"><span>Password (at least {minPassword} characters)</span><input class="input" type="password" bind:value={password} autocomplete="new-password" required /></label>
    <label class="field"><span>Repeat password</span><input class="input" type="password" bind:value={repeat} autocomplete="new-password" required /></label>
    {#if error}<Notice>{error}</Notice>{/if}
    <div class="actions"><button class="btn primary" disabled={busy || !username}>Create login</button></div>
  </form>
</AuthCard>
