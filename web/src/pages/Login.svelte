<script lang="ts">
  import AuthCard from '../components/AuthCard.svelte';
  import Notice from '../components/Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';

  let { ondone }: { ondone: () => void } = $props();
  let username = $state('');
  let password = $state('');
  let error = $state('');
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      await request('POST', '/api/auth/login', { username, password });
      ondone();
    } catch (err) {
      error = messageOf(err);
    } finally {
      busy = false;
    }
  }
</script>

<AuthCard title="Log in">
  <form onsubmit={submit} novalidate>
    <label class="field"><span>Username</span><input class="input" bind:value={username} autocomplete="username" required /></label>
    <label class="field"><span>Password</span><input class="input" type="password" bind:value={password} autocomplete="current-password" required /></label>
    {#if error}<Notice>{error}</Notice>{/if}
    <div class="actions"><button class="btn primary" disabled={busy || !username || !password}>Log in</button></div>
  </form>
</AuthCard>
