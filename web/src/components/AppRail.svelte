<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import Icon from './Icon.svelte';
  import { appIcons, shortLabels } from '../lib/apps.ts';
  import { health, watchHealth } from '../lib/health.svelte.ts';
  import { breathes, stateOf, tipOf } from '../lib/health.ts';
  import { groupByType, type Instance } from '../lib/instances.ts';
  import { overviewSidebar } from '../lib/menu.ts';
  import { hrefFor, type Route } from '../lib/router.ts';

  let { route, instances }: { route: Route; instances: Instance[] | null } = $props();
  let list = $derived(groupByType(instances ?? []).flatMap((g) => g.instances));
  let shorts = $derived.by(() => {
    const labels = shortLabels(list);
    return new Map(list.map((i, n) => [i.id, labels[n]]));
  });
  let current = $derived(route.page === 'app' ? route.id : '');
  let inApp = $derived(route.page === 'app' && list.some((i) => i.id === current));
  let side = $derived(overviewSidebar(route));

  const storeKey = 'arrhub.rail.wide';
  let wide = $state(read());

  function read(): boolean {
    try {
      return localStorage.getItem(storeKey) === '1';
    } catch {
      return false;
    }
  }

  function toggle() {
    wide = !wide;
    try {
      localStorage.setItem(storeKey, wide ? '1' : '0');
    } catch {
      return;
    }
  }

  $effect(() => watchHealth($state.snapshot(instances ?? [])));
</script>

{#snippet entry(e: { label: string; icon: ComponentProps<typeof Icon>['name']; href: string; active: boolean }, spelled: boolean)}
  <a class="app" href={e.href} title={e.label} aria-current={e.active ? 'page' : undefined}>
    <span class="icon"><Icon name={e.icon} size={20} /></span>
    <span class="label" class:hide={!wide && !spelled}>{e.label}</span>
  </a>
{/snippet}

<nav class="rail" class:wide aria-label="Main">
  {#each side.top as e (e.href)}{@render entry(e, true)}{/each}
  <hr />
  {#each list as i (i.id)}
    <a class="app" href={hrefFor({ page: 'app', id: i.id })} title={tipOf(i.name || i.id, health[i.id])} aria-current={i.id === current ? 'page' : undefined} style="--app: var(--app-{i.type})">
      <span class="icon"><Icon name={appIcons[i.type as keyof typeof appIcons] ?? 'server'} size={20} /><b class="dot {stateOf(health[i.id])}" class:breathe={breathes(stateOf(health[i.id]))}></b></span>
      <span class="label">{wide ? i.name || i.id : shorts.get(i.id)}</span>
    </a>
  {/each}
  {#if !inApp}
    <div class="bottom">
      <hr />
      {#each side.bottom as e (e.href)}{@render entry(e, false)}{/each}
    </div>
  {/if}
  <button class="app toggle" class:last={inApp} aria-expanded={wide} aria-label={wide ? 'Collapse app bar' : 'Expand app bar'} title={wide ? 'Collapse' : 'Expand'} onclick={toggle}>
    <span class="icon"><Icon name="panel" size={20} /></span>
    <span class="label" class:hide={!wide}>{wide ? 'Collapse' : 'Expand'}</span>
  </button>
</nav>

<style>
  .rail {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: var(--s1);
    width: var(--rail-width);
    height: 100%;
    padding: var(--s2) var(--s1);
    overflow-x: hidden;
    overflow-y: auto;
    border-right: 1px solid var(--line2);
    background: var(--glass-rail);
    backdrop-filter: var(--lg-filter);
    box-shadow: var(--lg-edge);
    background-image: var(--lg-shine);
    transition: width var(--dur-fast) var(--ease);
  }

  .rail.wide {
    width: var(--rail-wide);
  }

  .app {
    --app: var(--acc);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    min-height: 52px;
    padding: var(--s1);
    border-left: 3px solid transparent;
    border-radius: 0 var(--radius) var(--radius) 0;
    color: var(--dim);
    transition:
      background var(--dur-fast) var(--ease),
      color var(--dur-fast) var(--ease);
  }

  .wide .app {
    flex-direction: row;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s1) var(--s2);
  }

  .app:hover {
    background: var(--panel2);
    color: var(--txt);
  }

  .app[aria-current='page'] {
    border-left-color: var(--app);
    background: var(--hover);
    color: var(--txt);
  }

  .icon {
    position: relative;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius);
    color: var(--app);
  }

  .dot {
    position: absolute;
    top: 0;
    right: 0;
    width: 9px;
    height: 9px;
    border: 2px solid var(--rail);
    border-radius: 50%;
    background: var(--dim);
  }

  .dot.ok {
    background: var(--ok);
  }

  .dot.warn {
    background: var(--warn);
  }

  .dot.err {
    background: var(--err);
  }

  .label {
    max-width: 100%;
    overflow: hidden;
    font-size: var(--fs-s);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .wide .label {
    font-size: var(--fs);
  }

  .label.hide {
    display: none;
  }

  hr {
    width: 100%;
    margin: var(--s1) 0;
    border: 0;
    border-top: 1px solid var(--line2);
  }

  .bottom {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    margin-top: auto;
  }

  .toggle {
    width: 100%;
    border-top: 0;
    border-right: 0;
    border-bottom: 0;
    background: none;
    font: inherit;
    cursor: pointer;
  }

  .toggle.last {
    margin-top: auto;
  }

  @media (max-width: 768px) {
    .rail {
      display: none;
    }
  }
</style>
