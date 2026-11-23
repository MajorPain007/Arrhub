<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import Icon from './Icon.svelte';
  import { hrefFor, type Route } from '../lib/router.ts';

  let { route }: { route: Route } = $props();
  let section = $derived(route.page === 'overview' ? 'activity' : route.page === 'app' ? 'instances' : route.page);
</script>

{#snippet link(page: 'activity' | 'calendar' | 'instances' | 'settings' | 'diagnostics', label: string, icon: ComponentProps<typeof Icon>['name'])}
  <a href={hrefFor({ page })} class:active={section === page} aria-current={section === page ? 'page' : undefined}><Icon name={icon} /><span>{label}</span></a>
{/snippet}

<nav aria-label="Main">
  {@render link('activity', 'Activity', 'activity')}
  {@render link('calendar', 'Calendar', 'calendar')}
  {@render link('instances', 'Instances', 'server')}
  {@render link('settings', 'Settings', 'settings')}
  {@render link('diagnostics', 'Diagnostics', 'diagnostics')}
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
      display: flex;
      height: calc(var(--bottom-nav) + var(--safe-bottom));
      padding: 0 var(--safe-right) var(--safe-bottom) var(--safe-left);
      border-top: 1px solid var(--line2);
      background: var(--side);
    }

    a {
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      min-width: var(--tap);
      min-height: var(--bottom-nav);
      padding: var(--s1) 0;
      border-top: 3px solid transparent;
      color: var(--txt);
      font-size: var(--fs-s);
    }

    a span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    a.active {
      border-top-color: var(--acc);
      color: var(--acc);
    }
  }
</style>
