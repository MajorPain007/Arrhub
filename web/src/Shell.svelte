<script lang="ts">
  import Header from './components/Header.svelte';
  import InstanceTabs from './components/InstanceTabs.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import Notice from './components/Notice.svelte';
  import Activity from './pages/Activity.svelte';
  import Add from './pages/Add.svelte';
  import Api from './pages/Api.svelte';
  import Calendar from './pages/Calendar.svelte';
  import Detail from './pages/Detail.svelte';
  import Diagnostics from './pages/Diagnostics.svelte';
  import Instances from './pages/Instances.svelte';
  import Logs from './pages/Logs.svelte';
  import Library from './pages/Library.svelte';
  import Placeholder from './pages/Placeholder.svelte';
  import Settings from './pages/Settings.svelte';
  import ArrSettings from './pages/ArrSettings.svelte';
  import ManualImport from './pages/ManualImport.svelte';
  import Wanted from './pages/Wanted.svelte';
  import { messageOf, request } from './lib/api.ts';
  import type { AuthStatus } from './lib/auth.ts';
  import { typeLabels, type Instance } from './lib/instances.ts';
  import { hrefFor, parseHash } from './lib/router.ts';

  let { status, onlogout, onstatus }: { status: AuthStatus; onlogout: () => void; onstatus: () => Promise<void> } = $props();
  let route = $state(parseHash(location.hash));
  let instances = $state<Instance[] | null>(null);
  let error = $state('');

  const titles = { activity: 'Activity', calendar: 'Calendar', instances: 'Instances', logs: 'Logs', settings: 'Settings', diagnostics: 'Diagnostics', api: 'API', notfound: 'Page not found' };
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
  }
</script>

<svelte:head><title>{title} · arrhub</title></svelte:head>

<svelte:window onhashchange={navigated} />

<div class="shell">
  <Sidebar {route} {instances} {error} />
  <div class="main">
    <Header {title} {status} {instances} {onlogout} />
    <main class="content">
      {#key hrefFor(route)}
      <div class="rise">
      {#if route.page === 'instance'}
        {#if instance && (instance.type === 'sonarr' || instance.type === 'radarr')}
          <InstanceTabs {instance} view={route.view} />
          {#if route.item}
            <Detail {instance} id={route.item} />
          {:else if route.view === 'add'}
            <Add {instance} term={route.term} />
          {:else if route.view === 'import'}
            <ManualImport {instance} />
          {:else if route.view === 'settings'}
            <ArrSettings {instance} area={route.area} />
          {:else if route.view === 'wanted'}
            <Wanted {instance} />
          {:else}
            <Library {instance} />
          {/if}
        {:else if instance}
          <Placeholder text="{typeLabels[instance.type]} · {instance.url}" />
        {:else if instances}
          <Placeholder text="There is no instance with the ID {route.id}." />
        {:else if error}
          <Notice>Instances could not be loaded: {error}</Notice>
        {/if}
      {:else if route.page === 'instances'}
        <Instances {instances} {error} />
      {:else if route.page === 'logs'}
        <Logs {instances} {error} />
      {:else if route.page === 'settings'}
        <Settings {status} {instances} {error} onchange={loadInstances} {onstatus} />
      {:else if route.page === 'diagnostics'}
        <Diagnostics />
      {:else if route.page === 'api'}
        <Api />
      {:else if route.page === 'notfound'}
        <Placeholder text="This page does not exist." />
      {:else if route.page === 'activity'}
        <Activity {instances} />
      {:else if route.page === 'calendar'}
        <Calendar {instances} />
      {:else}
        <Placeholder text="This section is not built yet." />
      {/if}
      </div>
      {/key}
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

  @media (max-width: 768px) {
    .content {
      padding-bottom: calc(var(--s4) + var(--bottom-nav) + var(--safe-bottom));
    }
  }
</style>
