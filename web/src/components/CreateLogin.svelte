<script lang="ts">
  import Notice from './Notice.svelte';
  import { messageOf, request } from '../lib/api.ts';
  import { clampRunes, maxUsername, minPassword, newPasswordProblem } from '../lib/auth.ts';

  let { ondone, onerror, oncancel, cancelLabel = 'Cancel' }: { ondone: () => void; onerror?: (e: unknown) => void; oncancel?: () => void; cancelLabel?: string } = $props();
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
      await request('POST', '/api/auth/setup', { mode: 'local', username, password });
      ondone();
    } catch (err) {
      error = messageOf(err);
      onerror?.(err);
    } finally {
      busy = false;
    }
  }
</script>

<form onsubmit={submit} novalidate>
  <label class="field"><span>Username</span><input class="input" bind:value={username} oninput={() => (username = clampRunes(username, maxUsername))} autocomplete="username" required /></label>
  <label class="field"><span>Password (at least {minPassword} characters)</span><input class="input" type="password" bind:value={password} autocomplete="new-password" required /></label>
  <label class="field"><span>Repeat password</span><input class="input" type="password" bind:value={repeat} autocomplete="new-password" required /></label>
  {#if error}<Notice>{error}</Notice>{/if}
  <div class="actions">
    {#if oncancel}<button type="button" class="btn" disabled={busy} onclick={oncancel}>{cancelLabel}</button>{/if}
    <button class="btn primary" disabled={busy || !username}>Create login</button>
  </div>
</form>
