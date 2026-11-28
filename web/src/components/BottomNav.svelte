<script lang="ts">
  import Icon from './Icon.svelte';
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
</script>

<svelte:window onclick={(e) => !root?.contains(e.target as Node) && (open = false)} onkeydown={(e) => e.key === 'Escape' && (open = false)} onhashchange={() => (open = false)} />

<nav bind:this={root} aria-label="Main" style="--app: var(--app-{app?.type ?? 'none'}, var(--acc))">
  {#if open}
    <div class="sheet">
      {#each bar.more as e (e.label)}
        <a href={e.href} class:active={e.active} aria-current={e.active ? 'page' : undefined}><Icon name={e.icon} /><span>{e.label}</span></a>
      {/each}
    </div>
  {/if}
  <div class="dock">
    {#each bar.items as e (e.label)}
      <a href={e.href} class:active={e.active} aria-current={e.active ? 'page' : undefined}><Icon name={e.icon} /><span>{e.label}</span></a>
    {/each}
    {#if bar.more.length}
      <button class:active={bar.moreActive} aria-expanded={open} aria-haspopup="true" onclick={() => (open = !open)}><Icon name="view" /><span>More</span></button>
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
      right: 0;
      bottom: 0;
      left: 0;
      z-index: 20;
      display: block;
    }

    .dock {
      display: flex;
      height: calc(var(--bottom-nav) + var(--safe-bottom));
      padding: 0 var(--safe-right) var(--safe-bottom) var(--safe-left);
      border-top: 1px solid var(--line2);
      background: var(--glass-bar);
      backdrop-filter: var(--lg-filter);
      box-shadow: var(--lg-edge);
      background-image: var(--lg-shine);
    }

    .sheet {
      position: absolute;
      right: var(--s2);
      bottom: calc(var(--bottom-nav) + var(--safe-bottom) + var(--s2));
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
      border-top: 3px solid transparent;
      background: none;
      color: var(--txt);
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

    a.active,
    button.active {
      border-top-color: var(--app);
      color: var(--app);
    }

    .sheet a.active {
      background: var(--hover);
    }
  }
</style>
