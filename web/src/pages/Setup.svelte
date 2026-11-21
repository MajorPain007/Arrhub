<script lang="ts">
  import AuthCard from '../components/AuthCard.svelte';
  import Notice from '../components/Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { clampRunes, maxUsername, minPassword, newPasswordProblem } from '../lib/auth.ts';

  let { ondone }: { ondone: () => void } = $props();
  let username = $state('admin');
  let password = $state('');
  let repeat = $state('');
  let code = $state('');
  let error = $state('');
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = newPasswordProblem(password, repeat);
    if (error) return;
    busy = true;
    try {
      await request('POST', '/api/auth/setup', { username, password, code });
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
    <label class="field"><span>Username</span><input class="input" bind:value={username} oninput={() => (username = clampRunes(username, maxUsername))} autocomplete="username" required /></label>
    <label class="field"><span>Password (at least {minPassword} characters)</span><input class="input" type="password" bind:value={password} autocomplete="new-password" required /></label>
    <label class="field"><span>Repeat password</span><input class="input" type="password" bind:value={repeat} autocomplete="new-password" required /></label>
    <label class="field"><span>Setup code</span><input class="input" bind:value={code} autocomplete="off" autocapitalize="characters" spellcheck="false" required /></label>
    <p class="dim hint">arrhub writes the setup code to its log on every start without a password. Show it with <code>docker logs arrhub</code> or, on Unraid, under Docker → arrhub → Logs.</p>
    {#if error}<Notice>{error}</Notice>{/if}
    <div class="actions"><button class="btn primary" disabled={busy || !username || !code.trim()}>Create login</button></div>
  </form>
</AuthCard>

<style>
  .hint {
    margin: 0 0 var(--s3);
    font-size: var(--fs-m);
  }
</style>
