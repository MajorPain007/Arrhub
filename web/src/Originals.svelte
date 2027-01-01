<script lang="ts">
  import Icon from './components/Icon.svelte';
  import Notice from './components/Notice.svelte';
  import Settings from './pages/Settings.svelte';
  import { messageOf, request } from './lib/api.ts';
  import { appIcons } from './lib/apps.ts';
  import type { AuthStatus } from './lib/auth.ts';
  import { health, watchHealth } from './lib/health.svelte.ts';
  import { stateOf, tipOf } from './lib/health.ts';
  import { frame as t } from './lib/i18n.ts';
  import { groupByType, type Instance } from './lib/instances.ts';
  import { hrefFor, parseHash, type Route } from './lib/router.ts';

  let { status, onlogout, onstatus }: { status: AuthStatus; onlogout: () => void; onstatus: () => Promise<void> } = $props();
  let route = $state<Route>(parseHash(location.hash));
  let instances = $state<Instance[] | null>(null);
  let error = $state('');
  let opened = $state<string[]>([]);

  let list = $derived(groupByType(instances ?? []).flatMap((g) => g.instances));
  let settings = $derived(route.page === 'settings' || instances?.length === 0);
  let current = $derived(settings ? undefined : (list.find((i) => route.page === 'app' && i.id === route.id) ?? list[0]));

  async function load() {
    try {
      instances = await request<Instance[]>('GET', '/api/instances');
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  $effect(() => {
    if (current && !opened.includes(current.id)) opened.push(current.id);
  });
  $effect(() => watchHealth($state.snapshot(instances ?? [])));

  load();
</script>

<svelte:head><title>{current?.name ?? t('menu.settings')} · arrhub</title></svelte:head>
<svelte:window onhashchange={() => (route = parseHash(location.hash))} />

<div class="frame">
  <nav aria-label={t('header.menu')}>
    {#each list as i (i.id)}
      <a href={hrefFor({ page: 'app', id: i.id })} title={tipOf(i.name, health[i.id])} aria-current={current?.id === i.id ? 'page' : undefined} style="--app: var(--app-{i.type})">
        <span class="icon"><Icon name={appIcons[i.type as keyof typeof appIcons] ?? 'server'} size={22} /><b class="dot {stateOf(health[i.id])}"></b></span>
        <span class="name">{i.name}</span>
      </a>
    {/each}
    <a class="last" href={hrefFor({ page: 'settings' })} aria-current={settings ? 'page' : undefined}>
      <span class="icon"><Icon name="settings" size={22} /></span>
      <span class="name">{t('menu.settings')}</span>
    </a>
    {#if status.mode !== 'none' && status.username}
      <button onclick={onlogout}>
        <span class="icon"><Icon name="logout" size={22} /></span>
        <span class="name">{t('header.logout')}</span>
      </button>
    {/if}
  </nav>
  <main>
    {#each list.filter((i) => opened.includes(i.id)) as i (i.id)}
      <iframe src="/app/{i.id}/" title={i.name} class:shown={current?.id === i.id}></iframe>
    {/each}
    {#if settings || error}
      <div class="page">
        {#if settings}<Settings {status} {instances} {error} onchange={load} {onstatus} />{:else}<Notice>{t('settings.instancesFailed', { error })}</Notice>{/if}
      </div>
    {/if}
  </main>
</div>

<style>
  .frame {
    position: fixed;
    inset: 0;
    display: flex;
  }

  nav {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 2px;
    width: calc(96px + var(--safe-left));
    padding: calc(6px + var(--safe-top)) 4px 6px calc(4px + var(--safe-left));
    overflow-y: auto;
    border-right: 1px solid var(--line2);
    background: var(--side);
  }

  nav a,
  nav button {
    display: flex;
    flex: none;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 8px 2px;
    border: 0;
    border-radius: 4px;
    background: none;
    color: var(--side-txt);
    font: inherit;
    font-size: 12px;
    line-height: 1.2;
    text-align: center;
    cursor: pointer;
  }

  nav a:hover,
  nav button:hover {
    background: var(--side-on);
  }

  nav a[aria-current='page'] {
    background: var(--side-on);
    box-shadow: inset 3px 0 0 var(--app, var(--acc));
  }

  .last {
    margin-top: auto;
  }

  .icon {
    position: relative;
    display: grid;
    color: var(--app, currentColor);
  }

  .dot {
    position: absolute;
    top: -2px;
    right: -6px;
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }

  .name {
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  main {
    position: relative;
    flex: 1;
    min-width: 0;
  }

  iframe {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border: 0;
    visibility: hidden;
  }

  iframe.shown {
    visibility: visible;
  }

  .page {
    position: absolute;
    inset: 0;
    padding: var(--s4);
    overflow-y: auto;
    background: var(--bg);
  }

  @media (max-width: 768px) {
    .frame {
      flex-direction: column-reverse;
    }

    nav {
      flex-direction: row;
      width: auto;
      padding: 2px calc(4px + var(--safe-right)) calc(2px + var(--safe-bottom)) calc(4px + var(--safe-left));
      overflow: auto hidden;
      border-top: 1px solid var(--line2);
      border-right: 0;
    }

    nav a,
    nav button {
      flex: 1 0 60px;
      gap: 2px;
      padding: 6px 2px;
      font-size: 11px;
    }

    nav a[aria-current='page'] {
      box-shadow: inset 0 3px 0 var(--app, var(--acc));
    }

    .last {
      margin-top: 0;
    }
  }
</style>
