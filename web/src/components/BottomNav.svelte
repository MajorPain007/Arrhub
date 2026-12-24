<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import Dismiss from './Dismiss.svelte';
  import Icon from './Icon.svelte';
  import QueueCount from './QueueCount.svelte';
  import type { Instance } from '../lib/instances.ts';
  import { barOf } from '../lib/menu.ts';
  import type { Route } from '../lib/router.ts';

  let { route, instances }: { route: Route; instances: Instance[] | null } = $props();
  let app = $derived.by(() => {
    const r = route;
    return r.page === 'app' ? instances?.find((i) => i.id === r.id) : undefined;
  });
  let bar = $derived(barOf(route, app));
  let open = $state(false);
  let root: HTMLElement | undefined = $state();
  let button: HTMLButtonElement | undefined = $state();
</script>

<svelte:window onhashchange={() => (open = false)} />
<Dismiss bind:open {root} {button} />

<nav bind:this={root} aria-label={t('nav.main')} style="--app: var(--app-{app?.type ?? 'none'}, var(--acc))">
  {#if open}
    <div class="sheet">
      {#each bar.more as e (e.label)}
        <a href={e.href} class:active={e.active} aria-current={e.active ? 'page' : undefined}><Icon name={e.icon} /><span>{e.label}</span>{#if e.queue !== undefined}<QueueCount id={e.queue} />{/if}</a>
      {/each}
    </div>
  {/if}
  <div class="dock float">
    {#each bar.items as e (e.label)}
      <a href={e.href} class:active={e.active} aria-current={e.active ? 'page' : undefined}><Icon name={e.icon} /><span>{e.label}</span>{#if e.queue !== undefined}<QueueCount id={e.queue} />{/if}</a>
    {/each}
    {#if bar.more.length}
      <button bind:this={button} class:active={bar.moreActive} aria-expanded={open} aria-haspopup="true" onclick={() => (open = !open)}><Icon name="view" /><span>{t('common.more')}</span></button>
    {/if}
  </div>
</nav>

<style>
  nav {
    display: none;
  }

  @media (max-width: 768px) {
    nav {
      position: fixed;
      right: calc(var(--float-gap) + var(--safe-right));
      bottom: calc(var(--float-gap) + var(--safe-bottom));
      left: calc(var(--float-gap) + var(--safe-left));
      z-index: 20;
      display: block;
    }

    .dock {
      display: flex;
      height: var(--bottom-nav);
      border-radius: var(--float-radius-phone);
      --float-bg: var(--glass-bar);
    }

    .sheet {
      position: absolute;
      right: 0;
      bottom: calc(var(--bottom-nav) + var(--float-gap));
      display: flex;
      flex-direction: column;
      min-width: 180px;
      padding: var(--s2);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--panel2);
      box-shadow: 0 8px 24px var(--shade);
    }

    .sheet a {
      flex-direction: row;
      justify-content: flex-start;
      gap: var(--s3);
      min-height: var(--tap);
      padding: 0 var(--s3);
      border-top: 0;
      border-radius: var(--radius);
      font-size: var(--fs);
    }

    a,
    button {
      position: relative;
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      min-width: var(--tap);
      min-height: var(--bottom-nav);
      padding: var(--s1) 0;
      border: 0;
      border-top: 0;
      background: none;
      color: var(--dim);
      font: inherit;
      font-size: var(--fs-s);
      cursor: pointer;
    }

    a span,
    button span {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .dock :global(.qc) {
      position: absolute;
      top: 6px;
      left: calc(50% + 6px);
      margin: 0;
    }

    a.active,
    button.active {
      color: var(--app);
    }

    .sheet a.active {
      background: var(--hover);
    }
  }
</style>
