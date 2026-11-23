<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import Icon from './Icon.svelte';
  import { health, watchHealth } from '../lib/health.svelte.ts';
  import { healthLabel, healthTitle } from '../lib/health.ts';
  import { groupByType, type Instance } from '../lib/instances.ts';
  import { hrefFor, type Route } from '../lib/router.ts';

  let { route, instances, error }: { route: Route; instances: Instance[] | null; error: string } = $props();
  let current = $derived(hrefFor(route.page === 'app' ? { page: 'app', id: route.id } : route.page === 'overview' || route.page === 'activity' ? { page: 'activity' } : route));
  let groups = $derived(groupByType(instances ?? []));

  $effect(() => watchHealth($state.snapshot(instances ?? [])));
</script>

{#snippet link(target: Route, label: string, icon: ComponentProps<typeof Icon>['name'], cls = '', counts?: { errors: number; warnings: number })}
  {@const badge = counts && healthLabel(counts) ? { text: healthLabel(counts), title: healthTitle(counts) } : null}
  {@const bad = (counts?.errors ?? 0) > 0}
  {@const href = hrefFor(target)}
  <a {href} class={cls} class:active={href === current} aria-current={href === current ? 'page' : undefined}><Icon name={icon} /><span>{label}</span>{#if badge}<b class="health" class:bad={bad} title={badge.title} aria-label={badge.title}>{badge.text}</b>{/if}</a>
{/snippet}

<nav aria-label="Main">
  <div class="brand">arr<span>hub</span></div>
  <div class="section">
    {@render link({ page: 'activity' }, 'Activity', 'activity')}
    {@render link({ page: 'calendar' }, 'Calendar', 'calendar')}
    {@render link({ page: 'instances' }, 'Instances', 'server', 'phone')}
    {@render link({ page: 'logs' }, 'Logs', 'logs', 'desk')}
  </div>
  {#each groups as g (g.type)}
    <div class="section instances">
      <h3>{g.label}</h3>
      {#each g.instances as i (i.id)}
        {@render link({ page: 'app', id: i.id }, i.name || i.id, 'server', '', health[i.id])}
      {/each}
    </div>
  {/each}
  {#if error}
    <p class="hint err">Instances could not be loaded: {error}</p>
  {:else if instances?.length === 0}
    <p class="hint">No instances yet. Add them under <a href={hrefFor({ page: 'settings' })}>Settings</a>.</p>
  {/if}
  <div class="section bottom">
    {@render link({ page: 'settings' }, 'Settings', 'settings')}
    {@render link({ page: 'diagnostics' }, 'Diagnostics', 'diagnostics')}
    {@render link({ page: 'api' }, 'API', 'api', 'desk')}
  </div>
</nav>

<style>
  nav {
    display: flex;
    flex-direction: column;
    width: var(--side-width);
    height: 100%;
    padding: var(--s3) var(--s2);
    overflow-y: auto;
    border-right: 1px solid var(--line2);
    background: var(--side);
  }

  .brand {
    padding: var(--s1) var(--s3) var(--s3);
    font-size: var(--fs-xxl);
    font-weight: 700;
  }

  .brand span {
    color: var(--acc);
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin-bottom: var(--s4);
  }

  .bottom {
    margin-top: auto;
    margin-bottom: 0;
    padding-top: var(--s3);
    border-top: 1px solid var(--line2);
  }

  h3 {
    padding: 0 var(--s3) var(--s1);
    color: var(--dim);
    font-size: var(--fs-s);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  a {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s1) var(--s3);
    border-left: 3px solid transparent;
    border-radius: 0 var(--radius) var(--radius) 0;
    color: var(--txt);
    overflow: hidden;
    transition:
      background var(--dur-fast) var(--ease),
      color var(--dur-fast) var(--ease),
      border-color var(--dur-fast) var(--ease);
  }

  a span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  a.phone {
    display: none;
  }

  a:hover {
    background: var(--panel2);
    color: var(--txt);
  }

  a.active {
    border-left-color: var(--acc);
    background: var(--hover);
    color: var(--acc);
  }

  .health {
    margin-left: auto;
    padding: 0 var(--s2);
    border: 1px solid var(--warn);
    border-radius: 999px;
    color: var(--warn);
    font-size: var(--fs-s);
    font-weight: 600;
  }

  .health.bad {
    border-color: var(--err);
    color: var(--err);
  }

  .hint {
    margin: 0 var(--s3) var(--s4);
    color: var(--dim);
    font-size: var(--fs-m);
  }

  .hint a {
    display: inline;
    min-height: 0;
    padding: 0;
    border: 0;
    color: var(--acc);
  }

  .err {
    color: var(--err);
  }

  @media (max-width: 768px) {
    nav {
      position: fixed;
      right: 0;
      bottom: 0;
      left: 0;
      z-index: 20;
      flex-direction: row;
      width: auto;
      height: calc(var(--bottom-nav) + var(--safe-bottom));
      padding: 0 var(--safe-right) var(--safe-bottom) var(--safe-left);
      overflow: visible;
      border-top: 1px solid var(--line2);
      border-right: 0;
    }

    .brand,
    nav .instances,
    .hint,
    h3 {
      display: none;
    }

    .section,
    .bottom {
      display: contents;
    }

    a.phone {
      display: flex;
    }

    a.desk {
      display: none;
    }

    a {
      flex: 1;
      flex-direction: column;
      justify-content: center;
      gap: 2px;
      min-width: var(--tap);
      min-height: var(--bottom-nav);
      padding: var(--s1) 0;
      border-top: 3px solid transparent;
      border-left: 0;
      border-radius: 0;
      font-size: var(--fs-s);
    }

    a.active {
      border-top-color: var(--acc);
    }
  }
</style>
