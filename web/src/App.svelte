<script lang="ts">
  import Shell from './Shell.svelte';
  import Loading from './components/Loading.svelte';
  import SearchDialog from './components/SearchDialog.svelte';
  import SearchPills from './components/SearchPills.svelte';
  import Toasts from './components/Toasts.svelte';
  import Notice from './components/Notice.svelte';
  import Login from './pages/Login.svelte';
  import Setup from './pages/Setup.svelte';
  import { messageOf, onUnauthorized, request } from './lib/api.ts';
  import { screenFor, type AuthStatus } from './lib/auth.ts';

  let status = $state<AuthStatus | null>(null);
  let error = $state('');

  async function refresh() {
    try {
      status = await request<AuthStatus>('GET', '/api/auth/status');
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  async function logout() {
    try {
      await request('POST', '/api/auth/logout');
    } catch (e) {
      error = messageOf(e);
    }
    await refresh();
  }

  onUnauthorized(refresh);
  refresh();
</script>

{#if error}
  <div class="center">
    <Notice>arrhub could not be loaded: {error}</Notice>
    <button class="btn" onclick={refresh}>Try again</button>
  </div>
{:else if !status}
  <div class="center"><Loading /></div>
{:else if screenFor(status) === 'setup'}
  <Setup {status} ondone={refresh} />
{:else if screenFor(status) === 'login'}
  <Login ondone={refresh} />
{:else}
  <Shell {status} onlogout={logout} onstatus={refresh} />
{/if}

<SearchDialog />
<SearchPills />
<Toasts />

<style>
  .center {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    min-height: 100%;
    padding: 16px;
  }
</style>
