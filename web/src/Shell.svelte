<script lang="ts">
  import { untrack } from 'svelte';
  import Ambient from './components/Ambient.svelte';
  import AppStrip from './components/AppStrip.svelte';
  import Blocklist from './components/Blocklist.svelte';
  import BottomNav from './components/BottomNav.svelte';
  import Guard from './components/Guard.svelte';
  import Header from './components/Header.svelte';
  import PageTabs from './components/PageTabs.svelte';
  import ProviderArea from './components/ProviderArea.svelte';
  import ProwlarrSearch from './pages/ProwlarrSearch.svelte';
  import Notice from './components/Notice.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import Activity from './pages/Activity.svelte';
  import Add from './pages/Add.svelte';
  import Api from './pages/Api.svelte';
  import Calendar from './pages/Calendar.svelte';
  import Detail from './pages/Detail.svelte';
  import Dashboard from './pages/Dashboard.svelte';
  import Diagnostics from './pages/Diagnostics.svelte';
  import Logs from './pages/Logs.svelte';
  import Library from './pages/Library.svelte';
  import LibraryImport from './pages/LibraryImport.svelte';
  import Collections from './pages/Collections.svelte';
  import Discover from './pages/Discover.svelte';
  import Placeholder from './pages/Placeholder.svelte';
  import Settings from './pages/Settings.svelte';
  import ArrSettings from './pages/ArrSettings.svelte';
  import SabSettings from './pages/SabSettings.svelte';
  import ProwlarrHistory from './pages/ProwlarrHistory.svelte';
  import ProwlarrStats from './pages/ProwlarrStats.svelte';
  import Wanted from './pages/Wanted.svelte';
  import { ambientFor, latestOf, rotateEvery, rotates } from './lib/ambient.ts';
  import { art } from './lib/art.svelte.ts';
  import { messageOf, request } from './lib/api.ts';
  import type { AuthStatus } from './lib/auth.ts';
  import { typeLabels, type Instance } from './lib/instances.ts';
  import { pageOf } from './lib/apps.ts';
  import type { Latest, Overview } from './lib/overview.ts';
  import { dock } from './lib/dock.svelte.ts';
  import { look } from './lib/look.svelte.ts';
  import { navigationHeld } from './lib/leave.ts';
  import { poll } from './lib/poll.ts';
  import { hrefFor, legacyTarget, parseHash, type Route } from './lib/router.ts';
  import { keepScroll } from './lib/scroll.ts';
  import { loadFormats } from './lib/locale.ts';
  import { watchSession } from './lib/clientlog.ts';
  import { t } from './lib/i18n.ts';

  let { status, onlogout, onstatus }: { status: AuthStatus; onlogout: () => void; onstatus: () => Promise<void> } = $props();
  let route = $state<Route>({ page: 'overview' });
  let instances = $state<Instance[] | null>(null);
  let error = $state('');
  let top = $state(0);

  $effect(() => document.documentElement.style.setProperty('--top', `${top}px`));

  let instance = $derived.by(() => {
    const r = route;
    return r.page === 'app' ? instances?.find((i) => i.id === r.id) : undefined;
  });
  let page = $derived(route.page === 'app' && instance ? pageOf(instance.type, route) : null);
  let title = $derived(route.page === 'app' ? (instance ? instance.name : instances ? t('title.overview') : route.id) : t(`title.${route.page}`));

  async function loadInstances() {
    try {
      instances = await request<Instance[]>('GET', '/api/instances');
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  const rand = Math.random();
  let latest = $state<Latest[] | null>(null);
  let step = $state(0);
  let changing = $derived(rotates(route, instances));
  let sheet = $derived(changing && page !== 'queue' && page !== 'history');
  let backdrop = $derived(ambientFor(route, instances, latest, rand, step, art.title));

  $effect(() => {
    if (!changing || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    return poll(async () => untrack(() => void (step += 1)), rotateEvery);
  });

  async function loadLatest() {
    try {
      latest = latestOf(await request<Overview>('GET', '/api/overview'));
    } catch {
      latest = [];
    }
  }

  loadInstances();
  loadLatest();
  loadFormats();
  $effect(watchSession);

  let shell = $state<HTMLElement>();
  const arrive = keepScroll(window, (fn) => {
    const watch = new ResizeObserver(fn);
    watch.observe(shell!);
    return () => watch.disconnect();
  });

  function navigated() {
    if (navigationHeld()) return;
    look.menu = false;
    const moved = legacyTarget(location.hash);
    if (moved) history.replaceState(history.state, '', moved);
    route = parseHash(location.hash);
    arrive();
  }

  navigated();
</script>

<svelte:head><title>{title} · arrhub</title></svelte:head>

<svelte:window onhashchange={navigated} />

<div class="shell" style="--app: var(--app-{instance?.type ?? 'none'}, var(--acc))" bind:this={shell}>
  <Ambient src={look.arr ? '' : backdrop.src} tint={backdrop.tint} />
  <Guard small><Sidebar {route} {instances} /></Guard>
  <Guard small><BottomNav {route} {instances} /></Guard>
  <div class="main">
    <div class="top" bind:clientHeight={top}>
      <AppStrip {route} {instances} />
      <Header {title} {status} {instances} {onlogout} {onstatus} current={route.page === 'app' ? route.id : ''} />
      {#if look.arr}
        <div class="pagebar" bind:this={dock.slot}></div>
      {:else if route.page === 'app' && instance && page}
        <PageTabs {instance} {route} />
      {/if}
    </div>
    <main class="content">
      {#if error && route.page !== 'settings' && route.page !== 'logs'}
        <Notice>{t('settings.instancesFailed', { error })}</Notice>
      {/if}
      {#key hrefFor(route)}
      <div class="enter" class:sheet class:scrim={sheet}>
      <Guard>
      {#if route.page === 'app'}
        {#if instance && page}
          {#if page === 'detail' && route.item}
            <Detail {instance} id={route.item} episode={route.episode} />
          {:else if page === 'add'}
            <Add {instance} term={route.term} />
          {:else if page === 'libimport'}
            <LibraryImport {instance} />
          {:else if page === 'collections'}
            <Collections {instance} />
          {:else if page === 'discover'}
            <Discover {instance} />
          {:else if page === 'blocklist'}
            <Blocklist {instance} />
          {:else if instance.type === 'sabnzbd' && (page === 'settings' || page === 'system')}
            <SabSettings {instance} group={page} area={route.sub} />
          {:else if page === 'settings' || page === 'system'}
            <ArrSettings {instance} group={page} area={route.sub} />
          {:else if page === 'indexerhistory'}
            <ProwlarrHistory {instance} />
          {:else if page === 'stats'}
            <ProwlarrStats {instance} />
          {:else if page === 'wanted'}
            <Wanted {instance} kind={route.sub === 'cutoff' ? 'cutoff' : 'missing'} />
          {:else if page === 'indexers'}
            <ProviderArea {instance} area="indexer" label={t('menu.indexers')} />
          {:else if page === 'search'}
            <ProwlarrSearch {instance} />
          {:else if page === 'library'}
            <Library {instance} />
          {:else if page === 'calendar'}
            <Calendar {instances} only={instance.id} />
          {:else if page === 'queue' || page === 'history'}
            <Activity {instances} only={instance.id} tab={page} tabHref={(tab) => hrefFor({ page: 'app', id: instance.id, area: 'activity', sub: tab === 'history' ? tab : undefined })} />
          {/if}
        {:else if instance}
          <Placeholder text="{typeLabels[instance.type]} · {instance.url}" />
        {:else if instances}
          <Dashboard {instances} notice={t('shell.noInstance', { id: route.id })} />
        {/if}
      {:else if route.page === 'logs'}
        <Logs {instances} {error} />
      {:else if route.page === 'settings'}
        <Settings {status} {instances} {error} onchange={loadInstances} {onstatus} />
      {:else if route.page === 'diagnostics'}
        <Diagnostics />
      {:else if route.page === 'api'}
        <Api />
      {:else if route.page === 'notfound'}
        <Placeholder text={t('shell.notFound')} />
      {:else if route.page === 'overview'}
        <Dashboard {instances} />
      {:else if route.page === 'activity'}
        <Activity {instances} tab={route.sub ? 'history' : 'queue'} tabHref={(tab) => hrefFor(tab === 'history' ? { page: 'activity', sub: tab } : { page: 'activity' })} />
      {:else if route.page === 'calendar'}
        <Calendar {instances} />
      {:else}
        <Placeholder text={t('shell.notBuilt')} />
      {/if}
      </Guard>
      </div>
      {/key}
    </main>
  </div>
</div>

<style>
  .shell {
    position: relative;
    isolation: isolate;
    display: flex;
    min-height: 100%;
  }

  .main {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .top {
    position: sticky;
    top: 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
  }

  .content {
    display: flex;
    flex: 1;
    flex-direction: column;
    padding: var(--s4) calc(var(--s4) + var(--safe-right)) calc(var(--s4) + var(--safe-bottom)) calc(var(--s4) + var(--safe-left));
  }

  .enter {
    flex: 1 0 auto;
    min-width: 0;
  }

  .sheet {
    flex: 0 0 auto;
    padding: var(--s4);
    border: 1px solid var(--line2);
    border-radius: var(--radius);
    background: var(--glass);
  }

  @media (max-width: 768px) {
    .sheet {
      padding: var(--s3);
    }

    .content {
      padding-bottom: calc(var(--s4) + var(--bottom-nav) + var(--safe-bottom) + var(--float-gap) * 2);
    }
  }
</style>
