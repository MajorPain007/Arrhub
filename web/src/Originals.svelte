<script lang="ts">
  import Icon from './components/Icon.svelte';
  import Loading from './components/Loading.svelte';
  import Notice from './components/Notice.svelte';
  import Settings from './pages/Settings.svelte';
  import { explain, messageOf, request } from './lib/api.ts';
  import type { AuthStatus } from './lib/auth.ts';
  import { keepPages, pageOf, startOf } from './lib/frames.ts';
  import { t } from './lib/i18n.ts';
  import type { IconName } from './lib/icons.ts';
  import { sorted, stateOf, tipOf, type Check, type Instance } from './lib/instances.ts';
  import { poll } from './lib/poll.ts';

  let { status, onlogout, onstatus }: { status: AuthStatus; onlogout: () => void; onstatus: () => Promise<void> } = $props();
  let route = $state(pageOf(location.hash));
  let instances = $state<Instance[] | null>(null);
  let error = $state('');
  let opened = $state<string[]>([]);
  let checks = $state<Record<string, Check>>({});
  let frames = $state<Record<string, HTMLIFrameElement>>({});
  let broken = $state<Record<string, boolean>>({});

  let settings = $derived(route.page === 'settings' || instances?.length === 0);
  let current = $derived(settings ? undefined : (instances?.find((i) => route.page === 'app' && i.id === route.id) ?? instances?.[0]));

  async function load() {
    try {
      instances = sorted(await request<Instance[]>('GET', '/api/instances'));
      error = '';
    } catch (e) {
      error = messageOf(e);
    }
  }

  async function check({ id }: Instance) {
    checks[id] = await request<Check>('GET', `/api/instances/${id}/check`);
    if (broken[id] && !checks[id].error) frames[id].src = startOf(sessionStorage, id);
  }

  function shown(id: string) {
    const page = frames[id].contentDocument;
    broken[id] = !page || page.contentType === 'application/json';
  }

  function keep() {
    keepPages(
      sessionStorage,
      Object.entries(frames).flatMap(([id, frame]): [string, string][] => {
        const at = frame?.contentDocument?.location;
        return at ? [[id, at.pathname + at.search + at.hash]] : [];
      }),
    );
  }

  function reopen() {
    keep();
    opened = [];
  }

  async function changed() {
    await load();
    reopen();
  }

  $effect(() => {
    if (current && !opened.includes(current.id)) opened.push(current.id);
  });

  $effect(() => {
    const list = instances;
    if (route && list) return poll(() => Promise.all(list.map(check)), 60_000);
  });

  load();
</script>

<svelte:head><title>{current?.name ?? t('settings.title')} · arrhub</title></svelte:head>
<svelte:window onhashchange={() => (route = pageOf(location.hash))} onpagehide={keep} />

<div class="frame">
  <nav aria-label={t('nav.label')}>
    {#each instances ?? [] as i (i.id)}
      <a href="#/app/{i.id}" title={tipOf(i.name, checks[i.id])} aria-current={current?.id === i.id ? 'page' : undefined} style="--app: var(--app-{i.type})">
        <span class="icon"><Icon name={i.type as IconName} size={22} /><b class="dot {stateOf(checks[i.id])}"></b></span>
        <span class="name">{i.name}</span>
      </a>
    {/each}
    <a class="last tool" href="#/settings" title={t('settings.title')} aria-current={settings ? 'page' : undefined}>
      <Icon name="settings" size={22} />
      <span class="name">{t('settings.title')}</span>
    </a>
    {#if status.mode !== 'none' && status.username}
      <button class="tool" title={t('nav.logout')} onclick={onlogout}>
        <Icon name="logout" size={22} />
        <span class="name">{t('nav.logout')}</span>
      </button>
    {/if}
  </nav>
  <main>
    {#each (instances ?? []).filter((i) => opened.includes(i.id)) as i (i.id)}
      <iframe bind:this={frames[i.id]} src={startOf(sessionStorage, i.id)} title={i.name} class:shown={current?.id === i.id} onload={() => shown(i.id)}></iframe>
    {/each}
    {#if current && broken[current.id]}
      <div class="page">
        <Notice>{t('app.unreachable', { name: current.name, error: (checks[current.id] && explain(checks[current.id])) || t('app.noAnswer') })}</Notice>
        <button class="btn" onclick={() => current && check(current)}>{t('login.tryAgain')}</button>
      </div>
    {/if}
    {#if settings || !instances}
      <div class="page">
        {#if error}
          <Notice>{t('settings.instancesFailed', { error })}</Notice>
          <button class="btn" onclick={load}>{t('login.tryAgain')}</button>
        {:else if instances}
          <Settings {status} {instances} onchange={changed} onlang={reopen} {onstatus} />
        {:else}
          <Loading />
        {/if}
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
    color: var(--side-txt);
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
    color: inherit;
    font: inherit;
    font-size: 12px;
    line-height: 1.2;
    text-align: center;
    text-decoration: none;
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
    color: var(--app);
  }

  .dot {
    position: absolute;
    top: -2px;
    right: -6px;
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }

  .dot.ok {
    background: #27c24c;
  }

  .dot.warn {
    background: #ffa500;
  }

  .dot.err {
    background: #f05050;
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
    padding: calc(20px + var(--safe-top)) 20px 20px;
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
      flex: 1 0 auto;
      min-width: 52px;
      max-width: 96px;
      gap: 2px;
      padding: 6px 2px;
      font-size: 11px;
    }

    nav a[aria-current='page'] {
      box-shadow: inset 0 3px 0 var(--app, var(--acc));
    }

    nav .tool {
      justify-content: center;
      min-width: 38px;
      margin-top: 0;
    }

    .tool .name {
      display: none;
    }
  }
</style>
