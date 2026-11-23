<script lang="ts">
  import type { Instance } from '../lib/instances.ts';
  import { appMenu, isActive, place, routeOf } from '../lib/menu.ts';
  import { hrefFor, type AppRoute } from '../lib/router.ts';

  let { instance, route }: { instance: Instance; route: AppRoute } = $props();
  let at = $derived(place(instance.type, route));
  let group = $derived(appMenu(instance.type).find((m) => isActive(m, at, true) && m.children && m.area !== 'settings' && m.area !== 'system'));
</script>

{#if group?.children}
  <nav class="tabs" aria-label="{group.label} sections">
    {#each group.children as c (c.label)}
      <a class="tab" href={hrefFor(routeOf(instance.id, c))} aria-current={isActive(c, at) ? 'page' : undefined}>{c.label}</a>
    {/each}
  </nav>
{/if}

<style>
  .tabs {
    display: none;
  }

  @media (max-width: 768px) {
    .tabs {
      display: flex;
      gap: var(--s2);
      margin-bottom: var(--s4);
      overflow-x: auto;
      border-bottom: 1px solid var(--line2);
      scrollbar-width: none;
    }

    .tab {
      display: inline-flex;
      flex: none;
      align-items: center;
      min-height: var(--tap);
      padding: 0 var(--s4);
      border-bottom: 3px solid transparent;
      color: var(--dim);
      white-space: nowrap;
    }

    .tab[aria-current='page'] {
      border-bottom-color: var(--app, var(--acc));
      color: var(--txt);
    }
  }
</style>
