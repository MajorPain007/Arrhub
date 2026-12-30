<script lang="ts">
  import Shell from './Shell.svelte';
  import Loading from './components/Loading.svelte';
  import EpisodePopup from './components/EpisodePopup.svelte';
  import SearchDialog from './components/SearchDialog.svelte';
  import SearchPills from './components/SearchPills.svelte';
  import Toasts from './components/Toasts.svelte';
  import Notice from './components/Notice.svelte';
  import Login from './pages/Login.svelte';
  import Setup from './pages/Setup.svelte';
  import { messageOf, onUnauthorized, request } from './lib/api.ts';
  import { afterLogin, screenFor, type AuthStatus } from './lib/auth.ts';
  import { closeSearches } from './lib/searches.svelte.ts';
  import { t } from './lib/i18n.ts';
  import { prepareLang, useSavedLang } from './lib/locale.ts';

  let status = $state<AuthStatus | null>(null);
  let error = $state('');

  async function refresh() {
    try {
      const next = await request<AuthStatus>('GET', '/api/auth/status');
      if (next.authenticated) history.replaceState(history.state, '', afterLogin(location.hash) || '#/');
      else closeSearches();
      useSavedLang(next.language);
      if (screenFor(next) === 'app') await prepareLang(next.language).catch(() => {});
      status = next;
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  async function logout() {
    try {
      await request('POST', '/api/auth/logout');
      if (status?.mode === 'oidc') location.hash = '#/login/signedout';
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
    <Notice>{t('arr.loadFailed', { name: 'arrhub', error })}</Notice>
    <button class="btn" onclick={refresh}>{t('login.tryAgain')}</button>
  </div>
{:else if !status}
  <div class="center"><Loading /></div>
{:else if screenFor(status) === 'setup'}
  <Setup {status} ondone={refresh} />
{:else if screenFor(status) === 'login'}
  <Login {status} ondone={refresh} />
{:else}
  <Shell {status} onlogout={logout} onstatus={refresh} />
  <EpisodePopup />
  <SearchDialog />
  <SearchPills />
{/if}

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
