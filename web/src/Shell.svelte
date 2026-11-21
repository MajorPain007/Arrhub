<script lang="ts">
  import Header from './components/Header.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import Notice from './components/Notice.svelte';
  import Api from './pages/Api.svelte';
  import Diagnostics from './pages/Diagnostics.svelte';
  import Placeholder from './pages/Placeholder.svelte';
  import Settings from './pages/Settings.svelte';
  import { messageOf, request } from './lib/api.ts';
  import type { AuthStatus } from './lib/auth.ts';
  import { typeLabels, type Instance } from './lib/instances.ts';
  import { parseHash } from './lib/router.ts';

  let { status, onlogout, onstatus }: { status: AuthStatus; onlogout: () => void; onstatus: () => Promise<void> } = $props();
  let route = $state(parseHash(location.hash));
  let menuOpen = $state(false);
  let instances = $state<Instance[] | null>(null);
  let error = $state('');

  const titles = { activity: 'Activity', calendar: 'Calendar', settings: 'Settings', diagnostics: 'Diagnostics', api: 'API', notfound: 'Page not found' };
  let instance = $derived.by(() => {
    const r = route;
    return r.page === 'instance' ? instances?.find((i) => i.id === r.id) : undefined;
  });
  let title = $derived(route.page === 'instance' ? (instance?.name ?? route.id) : titles[route.page]);

  async function loadInstances() {
    try {
      instances = await request<Instance[]>('GET', '/api/instances');
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  loadInstances();

  function navigated() {
    route = parseHash(location.hash);
    menuOpen = false;
  }
</script>

<svelte:head><title>{title} · arrhub</title></svelte:head>

<svelte:window onhashchange={navigated} onkeydown={(e) => e.key === 'Escape' && (menuOpen = false)} />

<div class="shell">
  <Sidebar {route} {instances} {error} open={menuOpen} />
  {#if menuOpen}
    <button class="backdrop" aria-label="Close menu" onclick={() => (menuOpen = false)}></button>
  {/if}
  <div class="main">
    <Header {title} {status} {menuOpen} onmenu={() => (menuOpen = !menuOpen)} {onlogout} />
    <main class="content">
      {#if route.page === 'instance'}
        {#if instance}
          <Placeholder text="{typeLabels[instance.type]} · {instance.url}" />
        {:else if instances}
          <Placeholder text="There is no instance with the ID {route.id}." />
        {:else if error}
          <Notice>Instances could not be loaded: {error}</Notice>
        {/if}
      {:else if route.page === 'settings'}
        <Settings {status} {instances} {error} onchange={loadInstances} {onstatus} />
      {:else if route.page === 'diagnostics'}
        <Diagnostics />
      {:else if route.page === 'api'}
        <Api />
      {:else if route.page === 'notfound'}
        <Placeholder text="This page does not exist." />
      {:else}
        <Placeholder text="This section is not built yet." />
      {/if}
    </main>
  </div>
</div>

<style>
  .shell {
    display: flex;
    height: 100%;
    border-top: 3px solid transparent;
    border-image: var(--stripe) 1;
  }

  .main {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .content {
    flex: 1;
    padding: var(--s4) calc(var(--s4) + var(--safe-right)) calc(var(--s4) + var(--safe-bottom)) calc(var(--s4) + var(--safe-left));
    overflow: auto;
  }

  .backdrop {
    display: none;
  }

  @media (max-width: 768px) {
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 10;
      display: block;
      border: 0;
      background: var(--shade);
    }
  }
</style>
